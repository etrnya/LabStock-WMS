/**
 * Inventory Audit Service (PRD §5.4).
 * Records physical count differences without directly mutating Stock;
 * confirmed differences generate ADJUST transactions via TransactionService.
 */

var _valInv = typeof require === 'function' ? require('../utils/Validation.gs') : null;
var _idInv = typeof require === 'function' ? require('../utils/IDGenerator.gs') : null;
var _stkInv = typeof require === 'function' ? require('./StockService.gs') : null;
var _itmInv = typeof require === 'function' ? require('./ItemService.gs') : null;
var _txnInv = typeof require === 'function' ? require('./TransactionService.gs') : null;

var _assertNonNegInv = _valInv ? _valInv.assertNonNegativeInteger : assertNonNegativeInteger;
var _sanitizeInv = _valInv ? _valInv.sanitizeText : sanitizeText;
var _genInvId = _idInv ? _idInv.generateInventoryId : generateInventoryId;
var _formatIsoInv = _idInv ? _idInv.formatTaipeiIso : formatTaipeiIso;
var _StockServiceInv = _stkInv ? _stkInv.StockService : StockService;
var _ItemServiceInv = _itmInv ? _itmInv.ItemService : ItemService;
var _TransactionServiceInv = _txnInv ? _txnInv.TransactionService : TransactionService;

function InventoryService(store) {
  this.store = store;
  this.stockService = new _StockServiceInv(store);
  this.itemService = new _ItemServiceInv(store);
  this.transactionService = new _TransactionServiceInv(store);
}

InventoryService.prototype.recordCount = function (payload, operator) {
  var item = this.itemService.findItemOrThrow(payload.itemId);
  var actualQty = _assertNonNegInv(payload.actualQuantity, '實際盤點數量');
  var authStock = this.stockService.getAuthoritativeStock(item.Item_ID, item.Safety_Stock);
  var sysQty = authStock.Current_Stock;
  var diff = actualQty - sysQty;

  var record = {
    Inventory_ID: _genInvId(),
    Inventory_Date: _formatIsoInv(),
    Item_ID: String(item.Item_ID),
    System_Quantity: sysQty,
    Actual_Quantity: actualQty,
    Difference: diff,
    Operator_Email: operator.email,
    Note: _sanitizeInv(payload.note, 300),
    Adjustment_ID: '',
    Status: diff === 0 ? 'COMPLETED' : 'PENDING',
  };
  this.store.appendRecord('Inventory', record);
  return record;
};

InventoryService.prototype.applyAdjustmentFromCount = function (inventoryId, requestId, operator) {
  var rows = this.store.getAllRecords('Inventory');
  var target = null;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].Inventory_ID) === String(inventoryId)) {
      target = rows[i];
      break;
    }
  }
  if (!target || String(target.Status).toUpperCase() === 'COMPLETED') {
    return target;
  }

  var diff = Number(target.Difference || 0);
  if (diff === 0) {
    target.Status = 'COMPLETED';
    this.store.upsertByKey('Inventory', 'Inventory_ID', target);
    return target;
  }

  var adjResult = this.transactionService.submitAdjustment(
    {
      requestId: requestId,
      itemId: target.Item_ID,
      quantity: Math.abs(diff),
      adjustmentDirection: diff > 0 ? 'PLUS' : 'MINUS',
      note: '盤點調整 (' + target.Inventory_ID + ') ' + (target.Note || ''),
    },
    operator
  );

  target.Adjustment_ID = adjResult.transaction.Transaction_ID;
  target.Status = 'COMPLETED';
  this.store.upsertByKey('Inventory', 'Inventory_ID', target);
  return { inventory: target, adjustment: adjResult };
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { InventoryService: InventoryService };
}
