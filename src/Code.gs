/**
 * Google Apps Script Web App Entry Point & Public API (PRD §7).
 * All public functions enforce server-side AuthService and return unified okResponse/handleApiError.
 */

function doGet() {
  return HtmlService.createTemplateFromFile('frontend/Index')
    .evaluate()
    .setTitle(WMS_CONFIG.SYSTEM_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1');
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function _ctx_() {
  var store = new GasSheetStore();
  return {
    store: store,
    auth: new AuthService(store),
    items: new ItemService(store),
    stock: new StockService(store),
    txns: new TransactionService(store),
    inventory: new InventoryService(store),
  };
}

function getAppConfig() {
  try {
    var c = _ctx_();
    return okResponse({
      systemName: c.store.getSetting('SYSTEM_NAME', WMS_CONFIG.SYSTEM_NAME),
      version: c.store.getSetting('SYSTEM_VERSION', WMS_CONFIG.SYSTEM_VERSION),
      timezone: c.store.getSetting('TIMEZONE', WMS_CONFIG.TIMEZONE),
      maintenanceMode: c.store.getSetting('MAINTENANCE_MODE', 'FALSE') === 'TRUE',
      cacheState: c.store.getSetting('STOCK_CACHE_STATE', 'HEALTHY'),
    });
  } catch (e) {
    return handleApiError(e);
  }
}

function getCurrentUser() {
  try {
    var c = _ctx_();
    return okResponse(c.auth.requireUser('USER'));
  } catch (e) {
    return handleApiError(e);
  }
}

function getItems(filter) {
  try {
    var c = _ctx_();
    c.auth.requireUser('USER');
    return okResponse(c.items.getItems(filter));
  } catch (e) {
    return handleApiError(e);
  }
}

function getStockList(query) {
  try {
    var c = _ctx_();
    c.auth.requireUser('USER');
    return okResponse(c.stock.getStockList(query));
  } catch (e) {
    return handleApiError(e);
  }
}

function getStockDetail(itemId) {
  try {
    var c = _ctx_();
    c.auth.requireUser('USER');
    return okResponse(c.stock.getStockDetail(itemId));
  } catch (e) {
    return handleApiError(e);
  }
}

function submitInbound(payload) {
  try {
    var c = _ctx_();
    var user = c.auth.requireUser('USER');
    return okResponse(c.txns.submitInbound(payload || {}, user));
  } catch (e) {
    return handleApiError(e);
  }
}

function submitOutbound(payload) {
  try {
    var c = _ctx_();
    var user = c.auth.requireUser('USER');
    return okResponse(c.txns.submitOutbound(payload || {}, user));
  } catch (e) {
    return handleApiError(e);
  }
}

function getTransactions(query) {
  try {
    var c = _ctx_();
    c.auth.requireUser('USER');
    return okResponse(c.txns.getTransactions(query));
  } catch (e) {
    return handleApiError(e);
  }
}

// --- Item creation (USER + ADMIN allowed per workflow decision, with duplicate name+spec guard) ---

function createItem(payload) {
  try {
    var c = _ctx_();
    var user = c.auth.requireUser('USER');
    return okResponse(c.items.createItem(payload || {}, user));
  } catch (e) {
    return handleApiError(e);
  }
}

// --- ADMIN-only APIs ---

function updateItem(payload) {
  try {
    var c = _ctx_();
    c.auth.requireUser('ADMIN');
    return okResponse(c.items.updateItem(payload || {}));
  } catch (e) {
    return handleApiError(e);
  }
}

function deactivateItem(itemId) {
  try {
    var c = _ctx_();
    c.auth.requireUser('ADMIN');
    return okResponse(c.items.deactivateItem(itemId));
  } catch (e) {
    return handleApiError(e);
  }
}

function createOpening(payload) {
  try {
    var c = _ctx_();
    var admin = c.auth.requireUser('ADMIN');
    return okResponse(c.txns.createOpening(payload || {}, admin));
  } catch (e) {
    return handleApiError(e);
  }
}

function submitAdjustment(payload) {
  try {
    var c = _ctx_();
    var admin = c.auth.requireUser('ADMIN');
    return okResponse(c.txns.submitAdjustment(payload || {}, admin));
  } catch (e) {
    return handleApiError(e);
  }
}

function reverseTransaction(payload) {
  try {
    var c = _ctx_();
    var admin = c.auth.requireUser('ADMIN');
    return okResponse(c.txns.reverseTransaction(payload || {}, admin));
  } catch (e) {
    return handleApiError(e);
  }
}

function rebuildStock() {
  try {
    var c = _ctx_();
    c.auth.requireUser('ADMIN');
    return okResponse(c.stock.rebuildAllStock());
  } catch (e) {
    return handleApiError(e);
  }
}

function exportInventory() {
  try {
    var c = _ctx_();
    c.auth.requireUser('ADMIN');
    return okResponse({
      stock: c.stock.getStockList({ page: 1, pageSize: 1000 }).items,
      transactions: c.txns.getTransactions({ page: 1, pageSize: 5000 }).items,
    });
  } catch (e) {
    return handleApiError(e);
  }
}

function getInventoryRecords() {
  try {
    var c = _ctx_();
    c.auth.requireUser('ADMIN');
    return okResponse(c.store.getAllRecords('Inventory').reverse().slice(0, 100));
  } catch (e) {
    return handleApiError(e);
  }
}

function recordInventoryCount(payload) {
  try {
    var c = _ctx_();
    var admin = c.auth.requireUser('ADMIN');
    return okResponse(c.inventory.recordCount(payload || {}, admin));
  } catch (e) {
    return handleApiError(e);
  }
}

function applyInventoryAdjustment(payload) {
  try {
    var c = _ctx_();
    var admin = c.auth.requireUser('ADMIN');
    var p = payload || {};
    return okResponse(
      c.inventory.applyAdjustmentFromCount(p.inventoryId, p.requestId, admin)
    );
  } catch (e) {
    return handleApiError(e);
  }
}
