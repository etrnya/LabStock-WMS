/**
 * LabStock-WMS — Database Schema, Constants, and One-Click Sheet Initializer (M0)
 * Strictly aligned with GLOSSARY.md & docs/PRD.md v1.0.0.
 */

var WMS_CONFIG = {
  SYSTEM_NAME: 'LabStock-WMS',
  SYSTEM_VERSION: '1.0.0',
  TIMEZONE: 'Asia/Taipei',
  LOCK_TIMEOUT_MS: 30000,
  MAX_MEDIA_BYTES: 3 * 1024 * 1024,
  ALLOWED_MEDIA_MIMES: ['image/jpeg', 'image/png', 'image/webp'],
  DEFAULT_MEDIA_FOLDER_NAME: 'LabStock_WMS_Photos',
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
      'Photo_File_ID',
      'Photo_URL',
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
    ['ORG_NAME', '', '機關或單位名稱（選填，顯示於首頁橫幅上方）'],
    ['SITE_TITLE', '倉庫耗材管理系統', '倉庫名稱／首頁主標題'],
    ['SYSTEM_VERSION', '1.0.0', '版本'],
    ['TIMEZONE', 'Asia/Taipei', '時區'],
    ['REQUIRE_LOGIN', 'TRUE', '強制登入'],
    ['ALLOW_NEGATIVE_STOCK', 'FALSE', '禁止負庫存'],
    ['MAINTENANCE_MODE', 'FALSE', '維護模式'],
    ['STOCK_CACHE_VERSION', '1', '庫存快取版本'],
    ['STOCK_CACHE_STATE', 'HEALTHY', '庫存快取一致性狀態 (HEALTHY / STALE_RECOVERY_REQUIRED)'],
    ['ADMIN_PIN', '', '組長管理驗證碼（供個人 @gmail.com 管理者解鎖管理後台，留空則僅限部署者進入）'],
    ['MEDIA_FOLDER_ID', '', 'Google Drive 物品照片資料夾 ID（留空將於首次上傳自動建立）'],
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
    INVALID_MEDIA: 'INVALID_MEDIA',
    MEDIA_NOT_FOUND: 'MEDIA_NOT_FOUND',
  },
};

/**
 * Private initializer (underscore suffix blocks google.script.run, SEC-004).
 * Run once in Google Apps Script editor to create all 6 sheets & headers in the bound Spreadsheet.
 */
function setupWarehouseDatabase_() {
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
  migrateWarehouseSchema_();
  applySheetDropdowns_();
  return { success: true, sheets: sheetNames };
}

/**
 * Private validation helper (underscore suffix blocks google.script.run, SEC-004).
 * Applies Google Sheets dropdown (Data Validation) menus to all enum columns across Warehouse_DB.
 * Safe to run repeatedly; dynamically resolves column positions from row 1 headers.
 */
function applySheetDropdowns_() {
  var ss = getWarehouseSpreadsheet_();
  var columnRules = [
    { sheet: WMS_CONFIG.SHEETS.USERS, header: 'Role', values: ['USER', 'ADMIN'] },
    { sheet: WMS_CONFIG.SHEETS.USERS, header: 'Status', values: ['ACTIVE', 'DISABLED'] },
    { sheet: WMS_CONFIG.SHEETS.ITEMS, header: 'Status', values: ['ACTIVE', 'INACTIVE'] },
    {
      sheet: WMS_CONFIG.SHEETS.TRANSACTIONS,
      header: 'Type',
      values: ['OPENING', 'IN', 'OUT', 'ADJUST', 'REVERSAL'],
    },
    {
      sheet: WMS_CONFIG.SHEETS.TRANSACTIONS,
      header: 'Adjustment_Direction',
      values: ['PLUS', 'MINUS'],
    },
    {
      sheet: WMS_CONFIG.SHEETS.STOCK,
      header: 'Stock_Status',
      values: ['NORMAL', 'LOW', 'ZERO'],
    },
    {
      sheet: WMS_CONFIG.SHEETS.INVENTORY,
      header: 'Status',
      values: ['PENDING', 'COMPLETED'],
    },
  ];

  var applied = [];
  for (var i = 0; i < columnRules.length; i++) {
    var r = columnRules[i];
    var sheet = ss.getSheetByName(r.sheet);
    if (!sheet || sheet.getLastRow() === 0) continue;
    var lastCol = Math.max(1, sheet.getLastColumn());
    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (v) {
      return String(v || '').trim();
    });
    var colIdx = headers.indexOf(r.header) + 1;
    if (colIdx <= 0) continue;

    var maxRows = Math.max(2, sheet.getMaxRows());
    var rule = SpreadsheetApp.newDataValidation()
      .requireValueInList(r.values, true)
      .setAllowInvalid(false)
      .build();
    sheet.getRange(2, colIdx, maxRows - 1, 1).setDataValidation(rule);
    applied.push(r.sheet + '.' + r.header + ' (' + r.values.join('/') + ')');
  }

  // Apply row-specific dropdowns in Settings sheet for boolean & cache state keys
  var settingsSheet = ss.getSheetByName(WMS_CONFIG.SHEETS.SETTINGS);
  if (settingsSheet && settingsSheet.getLastRow() >= 2) {
    var settingKeyRules = {
      REQUIRE_LOGIN: ['TRUE', 'FALSE'],
      ALLOW_NEGATIVE_STOCK: ['TRUE', 'FALSE'],
      MAINTENANCE_MODE: ['TRUE', 'FALSE'],
      STOCK_CACHE_STATE: ['HEALTHY', 'STALE_RECOVERY_REQUIRED'],
    };
    var sLastRow = settingsSheet.getLastRow();
    var keys = settingsSheet.getRange(2, 1, sLastRow - 1, 1).getValues();
    for (var s = 0; s < keys.length; s++) {
      var k = String(keys[s][0] || '').trim();
      if (settingKeyRules[k]) {
        var sRule = SpreadsheetApp.newDataValidation()
          .requireValueInList(settingKeyRules[k], true)
          .setAllowInvalid(false)
          .build();
        settingsSheet.getRange(s + 2, 2).setDataValidation(sRule);
        applied.push('Settings.' + k + ' (' + settingKeyRules[k].join('/') + ')');
      }
    }
  }

  return { success: true, appliedDropdowns: applied };
}

/**
 * Private migration helper (underscore suffix blocks google.script.run, SEC-004).
 * Safely appends any missing new columns to existing sheets without modifying or deleting data.
 */
function migrateWarehouseSchema_() {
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
  // Ensure required Settings keys exist for existing databases
  var settingsSheet = ss.getSheetByName(WMS_CONFIG.SHEETS.SETTINGS);
  if (settingsSheet && settingsSheet.getLastRow() >= 1) {
    var sRows = settingsSheet.getRange(1, 1, settingsSheet.getLastRow(), 1).getValues();
    var existingKeys = {};
    for (var s = 1; s < sRows.length; s++) {
      var kName = String(sRows[s][0] || '').trim();
      if (kName) existingKeys[kName] = true;
    }
    var requiredSettings = [
      ['ORG_NAME', '', '機關或單位名稱（選填，顯示於首頁橫幅上方）'],
      ['SITE_TITLE', '倉庫耗材管理系統', '倉庫名稱／首頁主標題'],
      [
        'ADMIN_PIN',
        '',
        '組長管理驗證碼（供個人 @gmail.com 管理者解鎖管理後台，留空則僅限部署者進入）',
      ],
      [
        'MEDIA_FOLDER_ID',
        '',
        'Google Drive 物品照片資料夾 ID（留空將於首次上傳自動建立）',
      ],
    ];
    for (var r = 0; r < requiredSettings.length; r++) {
      if (!existingKeys[requiredSettings[r][0]]) {
        settingsSheet.appendRow(requiredSettings[r]);
        added.push('Settings.' + requiredSettings[r][0]);
      }
    }
  }
  applySheetDropdowns_();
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

/**
 * Owner-only GAS Editor entrypoint (visible in GAS Editor run dropdown).
 * Hard-gated by Session.getActiveUser() === Session.getEffectiveUser() so external
 * google.script.run callers (where activeUser is empty or non-owner) are strictly blocked.
 */
function adminMigrateDatabase() {
  var active =
    typeof Session !== 'undefined' && Session.getActiveUser
      ? String(Session.getActiveUser().getEmail() || '').trim().toLowerCase()
      : '';
  var effective =
    typeof Session !== 'undefined' && Session.getEffectiveUser
      ? String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase()
      : '';
  if (!active || !effective || active !== effective) {
    throw new Error('ACCESS_DENIED: 僅限系統擁有者於 Apps Script 編輯器執行資料庫遷移。');
  }
  return migrateWarehouseSchema_();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    WMS_CONFIG: WMS_CONFIG,
    adminMigrateDatabase: adminMigrateDatabase,
  };
}
