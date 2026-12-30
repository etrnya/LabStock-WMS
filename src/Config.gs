/**
 * LabStock-WMS — Database Schema, Constants, and One-Click Sheet Initializer (M0)
 * Strictly aligned with GLOSSARY.md & docs/PRD.md v1.0.0.
 */

var WMS_CONFIG = {
  SYSTEM_NAME: 'LabStock-WMS',
  SYSTEM_VERSION: '1.0.0',
  TIMEZONE: 'Asia/Taipei',
  LOCK_TIMEOUT_MS: 30000,
  SHEETS: {
    ITEMS: 'Items',
    TRANSACTIONS: 'Transactions',
    STOCK: 'Stock',
    INVENTORY: 'Inventory',
    USERS: 'Users',
    SETTINGS: 'Settings',
  },
  HEADERS: {
    Items: [
      'Item_ID',
      'Item_Name',
      'Specification',
      'Unit',
      'Safety_Stock',
      'Status',
      'Created_At',
      'Updated_At',
      'Created_By',
      'Category',
    ],
    Transactions: [
      'Transaction_ID',
      'Timestamp',
      'Type',
      'Item_ID',
      'Quantity',
      'Unit',
      'Operator_Email',
      'Operator_Name',
      'Counterparty',
      'Purpose',
      'Note',
      'Adjustment_Direction',
      'Reversal_Of',
      'Request_ID',
      'Transaction_Date',
      'Handler_Name',
    ],
    Stock: [
      'Item_ID',
      'Current_Stock',
      'Safety_Stock',
      'Stock_Status',
      'Last_Transaction_At',
      'Updated_At',
      'Category',
    ],
    Inventory: [
      'Inventory_ID',
      'Inventory_Date',
      'Item_ID',
      'System_Quantity',
      'Actual_Quantity',
      'Difference',
      'Operator_Email',
      'Note',
      'Adjustment_ID',
      'Status',
    ],
    Users: ['Email', 'Name', 'Role', 'Status', 'Created_At', 'Updated_At'],
    Settings: ['Key', 'Value', 'Description'],
  },
  DEFAULT_SETTINGS: [
    ['SYSTEM_NAME', 'LabStock-WMS', '系統名稱'],
    ['SYSTEM_VERSION', '1.0.0', '版本'],
    ['TIMEZONE', 'Asia/Taipei', '時區'],
    ['REQUIRE_LOGIN', 'TRUE', '強制登入'],
    ['ALLOW_NEGATIVE_STOCK', 'FALSE', '禁止負庫存'],
    ['MAINTENANCE_MODE', 'FALSE', '維護模式'],
    ['STOCK_CACHE_VERSION', '1', '庫存快取版本'],
    ['STOCK_CACHE_STATE', 'HEALTHY', '庫存快取一致性狀態 (HEALTHY / STALE_RECOVERY_REQUIRED)'],
    ['ADMIN_PIN', '', '組長管理驗證碼（供個人 @gmail.com 管理者解鎖管理後台，留空則僅限部署者進入）'],
  ],
  ERROR_CODES: {
    AUTH_REQUIRED: 'AUTH_REQUIRED',
    ACCESS_DENIED: 'ACCESS_DENIED',
    ITEM_NOT_FOUND: 'ITEM_NOT_FOUND',
    ITEM_INACTIVE: 'ITEM_INACTIVE',
    INVALID_QUANTITY: 'INVALID_QUANTITY',
    UNIT_MISMATCH: 'UNIT_MISMATCH',
    INSUFFICIENT_STOCK: 'INSUFFICIENT_STOCK',
    DUPLICATE_REQUEST: 'DUPLICATE_REQUEST',
    LOCK_TIMEOUT: 'LOCK_TIMEOUT',
    WRITE_FAILED: 'WRITE_FAILED',
    DATA_INCONSISTENT: 'DATA_INCONSISTENT',
    SYSTEM_MAINTENANCE: 'SYSTEM_MAINTENANCE',
  },
};

/**
 * Run once in Google Apps Script editor to create all 6 sheets & headers in the bound Spreadsheet.
 */
function setupWarehouseDatabase() {
  var ss = getWarehouseSpreadsheet_();
  var sheetNames = Object.keys(WMS_CONFIG.HEADERS);
  for (var i = 0; i < sheetNames.length; i++) {
    var name = sheetNames[i];
    var headers = WMS_CONFIG.HEADERS[name];
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
    }
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
    }
  }

  var settingsSheet = ss.getSheetByName(WMS_CONFIG.SHEETS.SETTINGS);
  if (settingsSheet && settingsSheet.getLastRow() <= 1) {
    var defaults = WMS_CONFIG.DEFAULT_SETTINGS;
    settingsSheet.getRange(2, 1, defaults.length, 3).setValues(defaults);
  }

  // Optionally remove default Sheet1/工作表1 if empty
  var defaultNames = ['Sheet1', '工作表1'];
  for (var j = 0; j < defaultNames.length; j++) {
    var dSheet = ss.getSheetByName(defaultNames[j]);
    if (dSheet && dSheet.getLastRow() === 0 && ss.getSheets().length > 1) {
      ss.deleteSheet(dSheet);
    }
  }
  migrateWarehouseSchema();
  return { success: true, sheets: sheetNames };
}

/**
 * Safely appends any missing new columns to existing sheets without modifying or deleting data.
 */
function migrateWarehouseSchema() {
  var ss = getWarehouseSpreadsheet_();
  var sheetNames = Object.keys(WMS_CONFIG.HEADERS);
  var added = [];
  for (var i = 0; i < sheetNames.length; i++) {
    var name = sheetNames[i];
    var expected = WMS_CONFIG.HEADERS[name];
    var sheet = ss.getSheetByName(name);
    if (!sheet || sheet.getLastRow() === 0) continue;
    var lastCol = Math.max(1, sheet.getLastColumn());
    var current = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (v) {
      return String(v || '').trim();
    });
    for (var c = 0; c < expected.length; c++) {
      if (current.indexOf(expected[c]) === -1) {
        var nextCol = current.length + 1;
        sheet.getRange(1, nextCol).setValue(expected[c]);
        current.push(expected[c]);
        added.push(name + '.' + expected[c]);
      }
    }
  }
  // Ensure ADMIN_PIN setting row exists for existing databases
  var settingsSheet = ss.getSheetByName(WMS_CONFIG.SHEETS.SETTINGS);
  if (settingsSheet && settingsSheet.getLastRow() >= 1) {
    var sRows = settingsSheet.getRange(1, 1, settingsSheet.getLastRow(), 1).getValues();
    var hasAdminPin = false;
    for (var s = 1; s < sRows.length; s++) {
      if (String(sRows[s][0] || '').trim() === 'ADMIN_PIN') {
        hasAdminPin = true;
        break;
      }
    }
    if (!hasAdminPin) {
      settingsSheet.appendRow([
        'ADMIN_PIN',
        '',
        '組長管理驗證碼（供個人 @gmail.com 管理者解鎖管理後台，留空則僅限部署者進入）',
      ]);
      added.push('Settings.ADMIN_PIN');
    }
  }
  return { success: true, addedColumns: added };
}

function getWarehouseSpreadsheet_() {
  if (typeof PropertiesService !== 'undefined') {
    var propId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
    if (propId) {
      return SpreadsheetApp.openById(propId);
    }
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { WMS_CONFIG: WMS_CONFIG };
}
