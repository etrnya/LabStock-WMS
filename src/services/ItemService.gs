/**
 * Item Master Service (PRD §5.1 & §7.3 / §7.8).
 */

var _valItem = typeof require === 'function' ? require('../utils/Validation.gs') : null;
var _idItem = typeof require === 'function' ? require('../utils/IDGenerator.gs') : null;
var _resItem = typeof require === 'function' ? require('../utils/Response.gs') : null;
var _stkItem = typeof require === 'function' ? require('./StockService.gs') : null;

var _assertNonEmptyItem = _valItem ? _valItem.assertNonEmptyString : assertNonEmptyString;
var _assertNonNegItem = _valItem ? _valItem.assertNonNegativeInteger : assertNonNegativeInteger;
var _formatIsoItem = _idItem ? _idItem.formatTaipeiIso : formatTaipeiIso;
var _WmsErrorItem = _resItem ? _resItem.WmsError : WmsError;
var _StockServiceItem = _stkItem ? _stkItem.StockService : StockService;

function ItemService(store) {
  this.store = store;
  this.stockService = new _StockServiceItem(store);
}

ItemService.prototype.getItems = function (filter) {
  var statusFilter = filter && filter.status ? String(filter.status).toUpperCase() : 'ACTIVE';
  var rows = this.store.getAllRecords('Items');
  if (statusFilter === 'ALL') {
    return rows;
  }
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].Status || '').toUpperCase() === statusFilter) {
      out.push(rows[i]);
    }
  }
  return out;
};

ItemService.prototype.findItemOrThrow = function (itemId) {
  var rows = this.store.getAllRecords('Items');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].Item_ID) === String(itemId)) {
      return rows[i];
    }
  }
  throw new _WmsErrorItem('ITEM_NOT_FOUND', '找不到物品編號：' + itemId);
};

ItemService.prototype.createItem = function (payload, operator) {
  var self = this;
  var itemId = _assertNonEmptyItem(payload.itemId, 'ITEM_NOT_FOUND', '物品編號不得為空。');
  var itemName = _assertNonEmptyItem(payload.itemName, 'INVALID_QUANTITY', '物品名稱不得為空。');
  var spec = _assertNonEmptyItem(payload.specification, 'INVALID_QUANTITY', '物品規格不得為空。');
  var unit = _assertNonEmptyItem(payload.unit, 'UNIT_MISMATCH', '固定庫存單位不得為空。');
  var safetyStock = _assertNonNegItem(
    payload.safetyStock !== undefined ? payload.safetyStock : 0,
    '安全庫存'
  );

  return this.store.withLock(function () {
    var existing = self.store.getAllRecords('Items');
    for (var i = 0; i < existing.length; i++) {
      if (String(existing[i].Item_ID) === itemId) {
        throw new _WmsErrorItem('DUPLICATE_REQUEST', '物品編號已存在：' + itemId);
      }
    }
    var now = _formatIsoItem();
    var record = {
      Item_ID: itemId,
      Item_Name: itemName,
      Specification: spec,
      Unit: unit,
      Safety_Stock: safetyStock,
      Status: 'ACTIVE',
      Created_At: now,
      Updated_At: now,
      Created_By: operator.email,
    };
    self.store.appendRecord('Items', record);
    self.store.upsertByKey('Stock', 'Item_ID', {
      Item_ID: itemId,
      Current_Stock: 0,
      Safety_Stock: safetyStock,
      Stock_Status: 'ZERO',
      Last_Transaction_At: '',
      Updated_At: now,
    });
    return record;
  });
};

ItemService.prototype.updateItem = function (payload) {
  var self = this;
  var itemId = _assertNonEmptyItem(payload.itemId, 'ITEM_NOT_FOUND', '物品編號不得為空。');

  return this.store.withLock(function () {
    var existing = self.findItemOrThrow(itemId);
    var nextUnit = payload.unit !== undefined ? String(payload.unit).trim() : String(existing.Unit);
    if (nextUnit !== String(existing.Unit)) {
      var authStock = self.stockService.getAuthoritativeStock(itemId, existing.Safety_Stock);
      if (authStock.Current_Stock !== 0) {
        throw new _WmsErrorItem(
          'UNIT_MISMATCH',
          '已有庫存之物品不得直接變更單位，請先清零庫存。'
        );
      }
    }
    var nextSafety =
      payload.safetyStock !== undefined
        ? _assertNonNegItem(payload.safetyStock, '安全庫存')
        : Number(existing.Safety_Stock || 0);

    var updated = {
      Item_ID: existing.Item_ID,
      Item_Name:
        payload.itemName !== undefined
          ? _assertNonEmptyItem(payload.itemName, 'INVALID_QUANTITY', '物品名稱不得為空。')
          : existing.Item_Name,
      Specification:
        payload.specification !== undefined
          ? _assertNonEmptyItem(payload.specification, 'INVALID_QUANTITY', '物品規格不得為空。')
          : existing.Specification,
      Unit: nextUnit,
      Safety_Stock: nextSafety,
      Status: existing.Status,
      Created_At: existing.Created_At,
      Updated_At: _formatIsoItem(),
      Created_By: existing.Created_By,
    };
    self.store.upsertByKey('Items', 'Item_ID', updated);
    self.stockService.syncSingleItemStock(updated);
    return updated;
  });
};

ItemService.prototype.deactivateItem = function (itemId) {
  var self = this;
  return this.store.withLock(function () {
    var existing = self.findItemOrThrow(itemId);
    var updated = {
      Item_ID: existing.Item_ID,
      Item_Name: existing.Item_Name,
      Specification: existing.Specification,
      Unit: existing.Unit,
      Safety_Stock: existing.Safety_Stock,
      Status: 'INACTIVE',
      Created_At: existing.Created_At,
      Updated_At: _formatIsoItem(),
      Created_By: existing.Created_By,
    };
    self.store.upsertByKey('Items', 'Item_ID', updated);
    return updated;
  });
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ItemService: ItemService };
}
