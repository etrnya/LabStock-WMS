/**
 * Authoritative Stock Calculation & Cache Rebuild Service (PRD §5.3 & §11.3).
 * Single source of stock calculation logic across the entire application.
 */

var _idModStock = typeof require === 'function' ? require('../utils/IDGenerator.gs') : null;
var _resStock = typeof require === 'function' ? require('../utils/Response.gs') : null;
var _formatTaipeiIsoStock = _idModStock ? _idModStock.formatTaipeiIso : formatTaipeiIso;
var _WmsErrorStock = _resStock ? _resStock.WmsError : WmsError;

function computeTransactionDelta(txn, txnById) {
  var type = String(txn.Type || '').toUpperCase();
  var qty = Number(txn.Quantity || 0);
  if (type === 'OPENING' || type === 'IN') {
    return qty;
  }
  if (type === 'OUT') {
    return -qty;
  }
  if (type === 'ADJUST') {
    var dir = String(txn.Adjustment_Direction || '').toUpperCase();
    return dir === 'MINUS' ? -qty : qty;
  }
  if (type === 'REVERSAL') {
    var origId = String(txn.Reversal_Of || '');
    var orig = txnById[origId];
    if (!orig) {
      throw new _WmsErrorStock(
        'DATA_INCONSISTENT',
        '沖銷交易找不到原交易編號：' + origId
      );
    }
    return -computeTransactionDelta(orig, txnById);
  }
  throw new _WmsErrorStock('DATA_INCONSISTENT', '未知交易類型：' + type);
}

function classifyStockStatus(currentStock, safetyStock) {
  var cur = Number(currentStock || 0);
  var safe = Number(safetyStock || 0);
  if (cur <= 0) {
    return 'ZERO';
  }
  if (cur <= safe) {
    return 'LOW';
  }
  return 'NORMAL';
}

function computeAuthoritativeStockForItem(itemId, allTransactions, safetyStock, category) {
  var txnById = {};
  for (var i = 0; i < allTransactions.length; i++) {
    txnById[String(allTransactions[i].Transaction_ID)] = allTransactions[i];
  }

  var stock = 0;
  var lastTxnAt = '';
  for (var j = 0; j < allTransactions.length; j++) {
    var t = allTransactions[j];
    if (String(t.Item_ID) !== String(itemId)) {
      continue;
    }
    stock += computeTransactionDelta(t, txnById);
    var ts = String(t.Timestamp || '');
    if (ts && (!lastTxnAt || ts > lastTxnAt)) {
      lastTxnAt = ts;
    }
  }

  return {
    Item_ID: String(itemId),
    Current_Stock: stock,
    Safety_Stock: Number(safetyStock || 0),
    Stock_Status: classifyStockStatus(stock, safetyStock),
    Last_Transaction_At: lastTxnAt,
    Updated_At: _formatTaipeiIsoStock(),
    Category: String(category || '未分類'),
  };
}

function StockService(store) {
  this.store = store;
}

StockService.prototype.getAuthoritativeStock = function (itemId, safetyStock, category) {
  var txns = this.store.getAllRecords('Transactions');
  return computeAuthoritativeStockForItem(itemId, txns, safetyStock, category);
};

StockService.prototype.syncSingleItemStock = function (item) {
  var computed = this.getAuthoritativeStock(item.Item_ID, item.Safety_Stock, item.Category);
  this.store.upsertByKey('Stock', 'Item_ID', computed);
  return computed;
};

StockService.prototype.rebuildAllStock = function () {
  var self = this;
  return this.store.withLock(function () {
    var items = self.store.getAllRecords('Items');
    var txns = self.store.getAllRecords('Transactions');
    var rebuilt = [];
    for (var i = 0; i < items.length; i++) {
      rebuilt.push(
        computeAuthoritativeStockForItem(
          items[i].Item_ID,
          txns,
          items[i].Safety_Stock,
          items[i].Category
        )
      );
    }
    self.store.replaceAllRecords('Stock', rebuilt);
    self.store.setSetting('STOCK_CACHE_STATE', 'HEALTHY', '庫存快取一致性狀態');
    return {
      rebuiltCount: rebuilt.length,
      cacheState: 'HEALTHY',
      rebuiltAt: _formatTaipeiIsoStock(),
    };
  });
};

StockService.prototype.getStockList = function (query) {
  var q = query || {};
  var keyword = String(q.keyword || '').trim().toLowerCase();
  var statusFilter = String(q.stockStatus || 'ALL').toUpperCase();
  var page = Math.max(1, Number(q.page || 1));
  var pageSize = Math.min(200, Math.max(1, Number(q.pageSize || 50)));

  var items = this.store.getAllRecords('Items');
  var stockRows = this.store.getAllRecords('Stock');
  var stockByItem = {};
  for (var i = 0; i < stockRows.length; i++) {
    stockByItem[String(stockRows[i].Item_ID)] = stockRows[i];
  }

  var merged = [];
  for (var j = 0; j < items.length; j++) {
    var it = items[j];
    var st = stockByItem[String(it.Item_ID)];
    var currentStock = st ? Number(st.Current_Stock || 0) : 0;
    var stockStatus = st
      ? String(st.Stock_Status || classifyStockStatus(currentStock, it.Safety_Stock))
      : classifyStockStatus(0, it.Safety_Stock);

    var row = {
      itemId: String(it.Item_ID),
      itemName: String(it.Item_Name),
      specification: String(it.Specification),
      unit: String(it.Unit),
      category: String(it.Category || '未分類'),
      safetyStock: Number(it.Safety_Stock || 0),
      itemStatus: String(it.Status),
      currentStock: currentStock,
      stockStatus: stockStatus,
      lastTransactionAt: st ? String(st.Last_Transaction_At || '') : '',
      photoFileId: String(it.Photo_File_ID || ''),
      photoUrl: String(it.Photo_URL || ''),
    };

    if (q.category && String(q.category) !== 'ALL' && row.category !== String(q.category)) {
      continue;
    }
    if (keyword) {
      var hay = (row.itemId + ' ' + row.category + ' ' + row.itemName + ' ' + row.specification).toLowerCase();
      if (hay.indexOf(keyword) === -1) {
        continue;
      }
    }
    if (statusFilter !== 'ALL' && row.stockStatus !== statusFilter) {
      continue;
    }
    merged.push(row);
  }

  var start = (page - 1) * pageSize;
  return {
    items: merged.slice(start, start + pageSize),
    total: merged.length,
    page: page,
    pageSize: pageSize,
    cacheState: this.store.getSetting('STOCK_CACHE_STATE', 'HEALTHY'),
  };
};

StockService.prototype.getStockDetail = function (itemId) {
  var items = this.store.getAllRecords('Items');
  var target = null;
  for (var i = 0; i < items.length; i++) {
    if (String(items[i].Item_ID) === String(itemId)) {
      target = items[i];
      break;
    }
  }
  if (!target) {
    throw new _WmsErrorStock('ITEM_NOT_FOUND', '找不到物品編號：' + itemId);
  }

  var txns = this.store.getAllRecords('Transactions');
  var authStock = computeAuthoritativeStockForItem(
    target.Item_ID,
    txns,
    target.Safety_Stock
  );
  var history = [];
  for (var j = txns.length - 1; j >= 0; j--) {
    if (String(txns[j].Item_ID) === String(itemId)) {
      history.push(txns[j]);
      if (history.length >= 30) {
        break;
      }
    }
  }

  return {
    item: target,
    stock: authStock,
    recentTransactions: history,
  };
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    computeTransactionDelta: computeTransactionDelta,
    classifyStockStatus: classifyStockStatus,
    computeAuthoritativeStockForItem: computeAuthoritativeStockForItem,
    StockService: StockService,
  };
}
