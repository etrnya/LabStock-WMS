/**
 * Core Transaction Engine with Non-Atomic Sheet Self-Healing Recovery (M1).
 * Implements PRD §6 & docs/RECOVERY_AND_CONSISTENCY_REVIEW.md (4 Defenses).
 */

var _valTxn = typeof require === 'function' ? require('../utils/Validation.gs') : null;
var _idTxn = typeof require === 'function' ? require('../utils/IDGenerator.gs') : null;
var _resTxn = typeof require === 'function' ? require('../utils/Response.gs') : null;
var _stkTxn = typeof require === 'function' ? require('./StockService.gs') : null;
var _itmTxn = typeof require === 'function' ? require('./ItemService.gs') : null;

var _assertPosInt = _valTxn ? _valTxn.assertPositiveInteger : assertPositiveInteger;
var _assertNonEmptyTxn = _valTxn ? _valTxn.assertNonEmptyString : assertNonEmptyString;
var _sanitizeTxn = _valTxn ? _valTxn.sanitizeText : sanitizeText;
var _genTxnId = _idTxn ? _idTxn.generateTransactionId : generateTransactionId;
var _formatIsoTxn = _idTxn ? _idTxn.formatTaipeiIso : formatTaipeiIso;
var _WmsErrorTxn = _resTxn ? _resTxn.WmsError : WmsError;
var _StockServiceTxn = _stkTxn ? _stkTxn.StockService : StockService;
var _computeDeltaTxn = _stkTxn ? _stkTxn.computeTransactionDelta : computeTransactionDelta;
var _computeAuthStockTxn = _stkTxn
  ? _stkTxn.computeAuthoritativeStockForItem
  : computeAuthoritativeStockForItem;
var _ItemServiceTxn = _itmTxn ? _itmTxn.ItemService : ItemService;

function TransactionService(store) {
  this.store = store;
  this.stockService = new _StockServiceTxn(store);
  this.itemService = new _ItemServiceTxn(store);
}

TransactionService.prototype._assertNotMaintenance = function () {
  var mode = String(this.store.getSetting('MAINTENANCE_MODE', 'FALSE')).toUpperCase();
  if (mode === 'TRUE') {
    throw new _WmsErrorTxn('SYSTEM_MAINTENANCE', '系統目前處於維護模式，暫停交易。');
  }
};

TransactionService.prototype._findByRequestId = function (allTxns, requestId) {
  for (var i = 0; i < allTxns.length; i++) {
    if (String(allTxns[i].Request_ID) === String(requestId)) {
      return allTxns[i];
    }
  }
  return null;
};

/**
 * Commit transaction with 4-defense non-atomic recovery:
 * - Step A: appendRecord('Transactions', txn) is the single commit point.
 * - Step B: upsert Stock cache; on failure, NEVER duplicate txn -> attempt 1 self-healing retry.
 * - If self-healing still fails -> mark STOCK_CACHE_STATE = STALE_RECOVERY_REQUIRED and raise DATA_INCONSISTENT
 *   carrying committedTransactionId so the client knows the ledger entry succeeded.
 */
TransactionService.prototype._commitAndSyncStock = function (txn, item) {
  try {
    this.store.appendRecord('Transactions', txn);
  } catch (writeErr) {
    throw new _WmsErrorTxn('WRITE_FAILED', '交易流水帳寫入失敗，未建立任何異動紀錄。');
  }

  // Step B: Update Stock cache with 1 automatic self-healing retry
  var syncSucceeded = false;
  var latestStock = null;
  for (var attempt = 1; attempt <= 2; attempt++) {
    try {
      latestStock = this.stockService.syncSingleItemStock(item);
      syncSucceeded = true;
      break;
    } catch (syncErr) {
      // retry once using authoritative recalculation
    }
  }

  if (!syncSucceeded) {
    try {
      this.store.setSetting(
        'STOCK_CACHE_STATE',
        'STALE_RECOVERY_REQUIRED',
        '部分寫入導致快取未同步，請管理者執行 rebuildStock()'
      );
    } catch (flagErr) {
      // even if setting flag fails, still return explicit DATA_INCONSISTENT with committedTransactionId
    }
    throw new _WmsErrorTxn(
      'DATA_INCONSISTENT',
      '交易已寫入流水帳（編號 ' +
        txn.Transaction_ID +
        '），但庫存快取同步失敗。請勿重複送出，並通知管理者執行庫存重建。',
      {
        committedTransactionId: txn.Transaction_ID,
        requestId: txn.Request_ID,
        itemId: txn.Item_ID,
        cacheState: 'STALE_RECOVERY_REQUIRED',
      }
    );
  }

  return {
    transaction: txn,
    stock: latestStock,
    duplicate: false,
  };
};

TransactionService.prototype._handleDuplicateHit = function (existingTxn, item) {
  // Opportunistically self-heal Stock cache if a previous attempt crashed mid-sync
  var latestStock = null;
  try {
    latestStock = this.stockService.syncSingleItemStock(item);
    if (
      String(this.store.getSetting('STOCK_CACHE_STATE', 'HEALTHY')).toUpperCase() ===
      'STALE_RECOVERY_REQUIRED'
    ) {
      this.store.setSetting('STOCK_CACHE_STATE', 'HEALTHY', '已由冪等重試自癒同步');
    }
  } catch (e) {
    latestStock = this.stockService.getAuthoritativeStock(item.Item_ID, item.Safety_Stock);
  }
  return {
    transaction: existingTxn,
    stock: latestStock,
    duplicate: true,
  };
};

TransactionService.prototype._normalizeDate = function (rawDate, fallbackIso) {
  var s = String(rawDate === null || rawDate === undefined ? '' : rawDate).trim();
  if (!s) {
    return String(fallbackIso).slice(0, 10);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    throw new _WmsErrorTxn('INVALID_QUANTITY', '日期格式必須為 YYYY-MM-DD。');
  }
  return s;
};

TransactionService.prototype.submitInbound = function (payload, operator) {
  var self = this;
  var requestId = _assertNonEmptyTxn(payload.requestId, 'INVALID_QUANTITY', '缺少 Request_ID。');
  var itemId = _assertNonEmptyTxn(payload.itemId, 'ITEM_NOT_FOUND', '請選擇物品。');
  var quantity = _assertPosInt(payload.quantity, '入庫數量');
  var handlerName = _sanitizeTxn(payload.handlerName || operator.name, 120);

  return this.store.withLock(function () {
    self._assertNotMaintenance();
    var item = self.itemService.findItemOrThrow(itemId);
    if (String(item.Status).toUpperCase() !== 'ACTIVE') {
      throw new _WmsErrorTxn('ITEM_INACTIVE', '該物品已停用，無法進行入庫。');
    }
    if (payload.unit && String(payload.unit).trim() !== String(item.Unit)) {
      throw new _WmsErrorTxn('UNIT_MISMATCH', '單位與物品主檔不符（應為：' + item.Unit + '）。');
    }

    var allTxns = self.store.getAllRecords('Transactions');
    var dup = self._findByRequestId(allTxns, requestId);
    if (dup) {
      return self._handleDuplicateHit(dup, item);
    }

    var nowIso = _formatIsoTxn();
    var txnDate = self._normalizeDate(payload.transactionDate, nowIso);
    var txn = {
      Transaction_ID: _genTxnId(),
      Timestamp: nowIso,
      Type: 'IN',
      Item_ID: String(item.Item_ID),
      Quantity: quantity,
      Unit: String(item.Unit),
      Operator_Email: operator.email,
      Operator_Name: operator.name,
      Counterparty: _sanitizeTxn(payload.counterparty, 120),
      Purpose: _sanitizeTxn(payload.purpose, 120),
      Note: _sanitizeTxn(payload.note, 300),
      Adjustment_Direction: '',
      Reversal_Of: '',
      Request_ID: requestId,
      Transaction_Date: txnDate,
      Handler_Name: handlerName,
    };
    return self._commitAndSyncStock(txn, item);
  });
};

TransactionService.prototype.submitOutbound = function (payload, operator) {
  var self = this;
  var requestId = _assertNonEmptyTxn(payload.requestId, 'INVALID_QUANTITY', '缺少 Request_ID。');
  var itemId = _assertNonEmptyTxn(payload.itemId, 'ITEM_NOT_FOUND', '請選擇物品。');
  var quantity = _assertPosInt(payload.quantity, '出庫數量');
  var counterparty = _assertNonEmptyTxn(payload.counterparty, 'INVALID_QUANTITY', '出庫必須填寫領用人。');

  return this.store.withLock(function () {
    self._assertNotMaintenance();
    var item = self.itemService.findItemOrThrow(itemId);
    if (String(item.Status).toUpperCase() !== 'ACTIVE') {
      throw new _WmsErrorTxn('ITEM_INACTIVE', '該物品已停用，無法進行出庫。');
    }
    if (payload.unit && String(payload.unit).trim() !== String(item.Unit)) {
      throw new _WmsErrorTxn('UNIT_MISMATCH', '單位與物品主檔不符（應為：' + item.Unit + '）。');
    }

    var allTxns = self.store.getAllRecords('Transactions');
    var dup = self._findByRequestId(allTxns, requestId);
    if (dup) {
      return self._handleDuplicateHit(dup, item);
    }

    // Defense 1: Authoritative read directly from Transactions under LockService
    var authStock = _computeAuthStockTxn(item.Item_ID, allTxns, item.Safety_Stock);
    if (authStock.Current_Stock < quantity) {
      throw new _WmsErrorTxn(
        'INSUFFICIENT_STOCK',
        '庫存不足，目前可用庫存為 ' + authStock.Current_Stock + ' ' + item.Unit + '。'
      );
    }

    var nowIsoOut = _formatIsoTxn();
    var txn = {
      Transaction_ID: _genTxnId(),
      Timestamp: nowIsoOut,
      Type: 'OUT',
      Item_ID: String(item.Item_ID),
      Quantity: quantity,
      Unit: String(item.Unit),
      Operator_Email: operator.email,
      Operator_Name: operator.name,
      Counterparty: _sanitizeTxn(counterparty, 120),
      Purpose: _sanitizeTxn(payload.purpose, 120),
      Note: _sanitizeTxn(payload.note, 300),
      Adjustment_Direction: '',
      Reversal_Of: '',
      Request_ID: requestId,
      Transaction_Date: self._normalizeDate(payload.transactionDate, nowIsoOut),
      Handler_Name: _sanitizeTxn(counterparty, 120),
    };
    return self._commitAndSyncStock(txn, item);
  });
};

TransactionService.prototype.createOpening = function (payload, operator) {
  var self = this;
  var requestId = _assertNonEmptyTxn(payload.requestId, 'INVALID_QUANTITY', '缺少 Request_ID。');
  var itemId = _assertNonEmptyTxn(payload.itemId, 'ITEM_NOT_FOUND', '請選擇物品。');
  var quantity = _assertPosInt(payload.quantity, '期初庫存數量');

  return this.store.withLock(function () {
    self._assertNotMaintenance();
    var item = self.itemService.findItemOrThrow(itemId);
    var allTxns = self.store.getAllRecords('Transactions');
    var dup = self._findByRequestId(allTxns, requestId);
    if (dup) {
      return self._handleDuplicateHit(dup, item);
    }

    var txn = {
      Transaction_ID: _genTxnId(),
      Timestamp: _formatIsoTxn(),
      Type: 'OPENING',
      Item_ID: String(item.Item_ID),
      Quantity: quantity,
      Unit: String(item.Unit),
      Operator_Email: operator.email,
      Operator_Name: operator.name,
      Counterparty: '期初盤點基準',
      Purpose: '期初庫存建立',
      Note: _sanitizeTxn(payload.note, 300),
      Adjustment_Direction: '',
      Reversal_Of: '',
      Request_ID: requestId,
    };
    return self._commitAndSyncStock(txn, item);
  });
};

TransactionService.prototype.submitAdjustment = function (payload, operator) {
  var self = this;
  var requestId = _assertNonEmptyTxn(payload.requestId, 'INVALID_QUANTITY', '缺少 Request_ID。');
  var itemId = _assertNonEmptyTxn(payload.itemId, 'ITEM_NOT_FOUND', '請選擇物品。');
  var quantity = _assertPosInt(payload.quantity, '調整數量');
  var direction = String(payload.adjustmentDirection || '').toUpperCase();
  if (direction !== 'PLUS' && direction !== 'MINUS') {
    throw new _WmsErrorTxn('INVALID_QUANTITY', '調整方向必須為 PLUS 或 MINUS。');
  }

  return this.store.withLock(function () {
    self._assertNotMaintenance();
    var item = self.itemService.findItemOrThrow(itemId);
    var allTxns = self.store.getAllRecords('Transactions');
    var dup = self._findByRequestId(allTxns, requestId);
    if (dup) {
      return self._handleDuplicateHit(dup, item);
    }

    if (direction === 'MINUS') {
      var authStock = _computeAuthStockTxn(item.Item_ID, allTxns, item.Safety_Stock);
      if (authStock.Current_Stock < quantity) {
        throw new _WmsErrorTxn('INSUFFICIENT_STOCK', '調整後將導致負庫存，已拒絕。');
      }
    }

    var txn = {
      Transaction_ID: _genTxnId(),
      Timestamp: _formatIsoTxn(),
      Type: 'ADJUST',
      Item_ID: String(item.Item_ID),
      Quantity: quantity,
      Unit: String(item.Unit),
      Operator_Email: operator.email,
      Operator_Name: operator.name,
      Counterparty: operator.name,
      Purpose: '盤點調整',
      Note: _sanitizeTxn(payload.note, 300),
      Adjustment_Direction: direction,
      Reversal_Of: '',
      Request_ID: requestId,
    };
    return self._commitAndSyncStock(txn, item);
  });
};

TransactionService.prototype.reverseTransaction = function (payload, operator) {
  var self = this;
  var requestId = _assertNonEmptyTxn(payload.requestId, 'INVALID_QUANTITY', '缺少 Request_ID。');
  var targetTxnId = _assertNonEmptyTxn(payload.targetTransactionId, 'ITEM_NOT_FOUND', '請指定原交易編號。');
  var reason = _assertNonEmptyTxn(payload.reason, 'INVALID_QUANTITY', '沖銷必須填寫原因。');

  return this.store.withLock(function () {
    self._assertNotMaintenance();
    var allTxns = self.store.getAllRecords('Transactions');
    var dup = self._findByRequestId(allTxns, requestId);
    if (dup) {
      var dupItem = self.itemService.findItemOrThrow(dup.Item_ID);
      return self._handleDuplicateHit(dup, dupItem);
    }

    var txnById = {};
    var orig = null;
    for (var i = 0; i < allTxns.length; i++) {
      var t = allTxns[i];
      txnById[String(t.Transaction_ID)] = t;
      if (String(t.Transaction_ID) === targetTxnId) {
        orig = t;
      }
    }
    if (!orig) {
      throw new _WmsErrorTxn('ITEM_NOT_FOUND', '找不到原交易編號：' + targetTxnId);
    }
    if (String(orig.Type).toUpperCase() === 'REVERSAL') {
      throw new _WmsErrorTxn('ACCESS_DENIED', '不得沖銷沖銷交易 (REVERSAL)。');
    }

    for (var j = 0; j < allTxns.length; j++) {
      if (
        String(allTxns[j].Type).toUpperCase() === 'REVERSAL' &&
        String(allTxns[j].Reversal_Of) === targetTxnId
      ) {
        throw new _WmsErrorTxn('DUPLICATE_REQUEST', '原交易已被沖銷，不得重複沖銷：' + targetTxnId);
      }
    }

    var item = self.itemService.findItemOrThrow(orig.Item_ID);
    var reversalDelta = -_computeDeltaTxn(orig, txnById);
    if (reversalDelta < 0) {
      var authStock = _computeAuthStockTxn(item.Item_ID, allTxns, item.Safety_Stock);
      if (authStock.Current_Stock + reversalDelta < 0) {
        throw new _WmsErrorTxn('INSUFFICIENT_STOCK', '沖銷此入庫交易將導致負庫存，已拒絕。');
      }
    }

    var revTxn = {
      Transaction_ID: _genTxnId(),
      Timestamp: _formatIsoTxn(),
      Type: 'REVERSAL',
      Item_ID: String(orig.Item_ID),
      Quantity: Number(orig.Quantity),
      Unit: String(orig.Unit),
      Operator_Email: operator.email,
      Operator_Name: operator.name,
      Counterparty: operator.name,
      Purpose: '交易沖銷',
      Note: _sanitizeTxn(reason, 300),
      Adjustment_Direction: '',
      Reversal_Of: targetTxnId,
      Request_ID: requestId,
    };
    return self._commitAndSyncStock(revTxn, item);
  });
};

TransactionService.prototype.getTransactions = function (query) {
  var q = query || {};
  var page = Math.max(1, Number(q.page || 1));
  var pageSize = Math.min(200, Math.max(1, Number(q.pageSize || 50)));
  var all = this.store.getAllRecords('Transactions');
  var filtered = [];

  for (var i = all.length - 1; i >= 0; i--) {
    var t = all[i];
    if (q.itemId && String(t.Item_ID) !== String(q.itemId)) continue;
    if (q.type && String(t.Type).toUpperCase() !== String(q.type).toUpperCase()) continue;
    if (q.operatorEmail && String(t.Operator_Email).toLowerCase() !== String(q.operatorEmail).toLowerCase()) continue;
    if (q.dateFrom && String(t.Timestamp) < String(q.dateFrom)) continue;
    if (q.dateTo && String(t.Timestamp) > String(q.dateTo)) continue;
    filtered.push(t);
  }

  var start = (page - 1) * pageSize;
  return {
    items: filtered.slice(start, start + pageSize),
    total: filtered.length,
    page: page,
    pageSize: pageSize,
  };
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { TransactionService: TransactionService };
}
