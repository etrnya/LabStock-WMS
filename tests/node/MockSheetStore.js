/**
 * In-memory MockSheetStore with programmable fault injection for Node.js tests.
 */

const { WmsError } = require('../../src/utils/Response.gs');
const { WMS_CONFIG } = require('../../src/Config.gs');

class MockSheetStore {
  constructor() {
    this.tables = {
      Items: [],
      Transactions: [],
      Stock: [],
      Inventory: [],
      Users: [
        {
          Email: 'admin@lab.example',
          Name: '系統管理員',
          Role: 'ADMIN',
          Status: 'ACTIVE',
          Created_At: '2026-12-30T00:00:00+08:00',
          Updated_At: '2026-12-30T00:00:00+08:00',
        },
        {
          Email: 'user@lab.example',
          Name: '王小明',
          Role: 'USER',
          Status: 'ACTIVE',
          Created_At: '2026-12-30T00:00:00+08:00',
          Updated_At: '2026-12-30T00:00:00+08:00',
        },
      ],
      Settings: WMS_CONFIG.DEFAULT_SETTINGS.map(([Key, Value, Description]) => ({
        Key,
        Value,
        Description,
      })),
    };

    // Fault injection knobs
    this.failNextTxnAppend = 0;
    this.failNextStockUpsert = 0;
    this.forceLockTimeout = false;
    this._locked = false;
  }

  getAllRecords(sheetName) {
    return this.tables[sheetName].map((r) => ({ ...r }));
  }

  appendRecord(sheetName, record) {
    if (sheetName === 'Transactions' && this.failNextTxnAppend > 0) {
      this.failNextTxnAppend -= 1;
      throw new Error('Injected Transactions appendRow failure');
    }
    this.tables[sheetName].push({ ...record });
  }

  upsertByKey(sheetName, keyColumn, record) {
    if (sheetName === 'Stock' && this.failNextStockUpsert > 0) {
      this.failNextStockUpsert -= 1;
      throw new Error('Injected Stock upsert failure');
    }
    const list = this.tables[sheetName];
    const idx = list.findIndex((r) => String(r[keyColumn]) === String(record[keyColumn]));
    if (idx >= 0) {
      list[idx] = { ...record };
    } else {
      list.push({ ...record });
    }
  }

  replaceAllRecords(sheetName, records) {
    this.tables[sheetName] = records.map((r) => ({ ...r }));
  }

  getSetting(key, defaultVal) {
    const row = this.tables.Settings.find((r) => String(r.Key) === String(key));
    return row ? String(row.Value) : defaultVal;
  }

  setSetting(key, value, description = '') {
    this.upsertByKey('Settings', 'Key', {
      Key: String(key),
      Value: String(value),
      Description: description,
    });
  }

  withLock(fn) {
    if (this.forceLockTimeout || this._locked) {
      throw new WmsError('LOCK_TIMEOUT', 'LockService timeout');
    }
    this._locked = true;
    try {
      return fn();
    } finally {
      this._locked = false;
    }
  }
}

module.exports = { MockSheetStore };
