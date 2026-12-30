/**
 * Google Sheets & LockService Repository Adapter (Infrastructure Layer).
 * Can be replaced by MockSheetStore in Node.js for unit, concurrency, and fault-injection tests.
 */

var _cfgRepo = typeof require === 'function' ? require('../Config.gs') : null;
var _resRepo = typeof require === 'function' ? require('../utils/Response.gs') : null;
var _idRepo = typeof require === 'function' ? require('../utils/IDGenerator.gs') : null;
var _WMS_CFG_REPO = _cfgRepo ? _cfgRepo.WMS_CONFIG : WMS_CONFIG;
var _WmsErrorRepo = _resRepo ? _resRepo.WmsError : WmsError;
var _formatIsoRepo = _idRepo ? _idRepo.formatTaipeiIso : formatTaipeiIso;

function GasSheetStore(spreadsheet) {
  this.ss = spreadsheet || getWarehouseSpreadsheet_();
}

GasSheetStore.prototype._getSheet = function (sheetName) {
  var sheet = this.ss.getSheetByName(sheetName);
  if (!sheet) {
    throw new _WmsErrorRepo(
      'DATA_INCONSISTENT',
      '找不到必要工作表：' + sheetName + '，請先執行 setupWarehouseDatabase()。'
    );
  }
  return sheet;
};

GasSheetStore.prototype.getAllRecords = function (sheetName) {
  var sheet = this._getSheet(sheetName);
  var lastRow = sheet.getLastRow();
  var headers = _WMS_CFG_REPO.HEADERS[sheetName];
  if (lastRow <= 1) {
    return [];
  }
  var values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  var out = [];
  for (var r = 0; r < values.length; r++) {
    var row = values[r];
    var obj = {};
    var hasData = false;
    for (var c = 0; c < headers.length; c++) {
      var v = row[c];
      if (v instanceof Date) {
        var iso = _formatIsoRepo(v);
        v = headers[c] === 'Transaction_Date' ? iso.slice(0, 10) : iso;
      }
      if (v !== '' && v !== null && v !== undefined) {
        hasData = true;
      }
      obj[headers[c]] = v;
    }
    if (hasData) {
      out.push(obj);
    }
  }
  return out;
};

GasSheetStore.prototype.appendRecord = function (sheetName, record) {
  var sheet = this._getSheet(sheetName);
  var headers = _WMS_CFG_REPO.HEADERS[sheetName];
  var row = [];
  for (var i = 0; i < headers.length; i++) {
    var val = record[headers[i]];
    row.push(val === undefined || val === null ? '' : val);
  }
  sheet.appendRow(row);
  if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) {
    SpreadsheetApp.flush();
  }
};

GasSheetStore.prototype.upsertByKey = function (sheetName, keyColumn, record) {
  var sheet = this._getSheet(sheetName);
  var headers = _WMS_CFG_REPO.HEADERS[sheetName];
  var keyIdx = headers.indexOf(keyColumn);
  if (keyIdx < 0) {
    throw new _WmsErrorRepo('WRITE_FAILED', 'Invalid keyColumn: ' + keyColumn);
  }
  var keyVal = String(record[keyColumn]);
  var rowData = [];
  for (var i = 0; i < headers.length; i++) {
    var val = record[headers[i]];
    rowData.push(val === undefined || val === null ? '' : val);
  }

  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    var keys = sheet.getRange(2, keyIdx + 1, lastRow - 1, 1).getValues();
    for (var r = 0; r < keys.length; r++) {
      if (String(keys[r][0]) === keyVal) {
        sheet.getRange(r + 2, 1, 1, headers.length).setValues([rowData]);
        if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) {
          SpreadsheetApp.flush();
        }
        return;
      }
    }
  }
  sheet.appendRow(rowData);
  if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) {
    SpreadsheetApp.flush();
  }
};

GasSheetStore.prototype.replaceAllRecords = function (sheetName, records) {
  var sheet = this._getSheet(sheetName);
  var headers = _WMS_CFG_REPO.HEADERS[sheetName];
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, headers.length).clearContent();
  }
  if (!records || records.length === 0) {
    if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) {
      SpreadsheetApp.flush();
    }
    return;
  }
  var rows = [];
  for (var r = 0; r < records.length; r++) {
    var row = [];
    for (var c = 0; c < headers.length; c++) {
      var val = records[r][headers[c]];
      row.push(val === undefined || val === null ? '' : val);
    }
    rows.push(row);
  }
  sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) {
    SpreadsheetApp.flush();
  }
};

GasSheetStore.prototype.getSetting = function (key, defaultVal) {
  var rows = this.getAllRecords('Settings');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].Key) === String(key)) {
      return String(rows[i].Value);
    }
  }
  return defaultVal;
};

GasSheetStore.prototype.setSetting = function (key, value, description) {
  this.upsertByKey('Settings', 'Key', {
    Key: String(key),
    Value: String(value),
    Description: description || '',
  });
};

GasSheetStore.prototype.withLock = function (fn) {
  var lock = LockService.getScriptLock();
  var acquired = lock.tryLock(_WMS_CFG_REPO.LOCK_TIMEOUT_MS);
  if (!acquired) {
    throw new _WmsErrorRepo('LOCK_TIMEOUT', '系統忙碌中，無法取得交易鎖定，請稍後重試。');
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { GasSheetStore: GasSheetStore };
}
