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

function include_(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function _ctx_() {
  var store = new GasSheetStore();
  var media = new DriveMediaStore(store);
  return {
    store: store,
    media: media,
    auth: new AuthService(store),
    items: new ItemService(store, media),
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
      orgName: c.store.getSetting('ORG_NAME', ''),
      siteTitle: c.store.getSetting('SITE_TITLE', '倉庫耗材管理系統'),
      version: c.store.getSetting('SYSTEM_VERSION', WMS_CONFIG.SYSTEM_VERSION),
      timezone: c.store.getSetting('TIMEZONE', WMS_CONFIG.TIMEZONE),
      maintenanceMode: c.store.getSetting('MAINTENANCE_MODE', 'FALSE') === 'TRUE',
      cacheState: c.store.getSetting('STOCK_CACHE_STATE', 'HEALTHY'),
    });
  } catch (e) {
    return handleApiError(e);
  }
}

function registerSelfUser(payload) {
  try {
    var c = _ctx_();
    return okResponse(c.auth.registerSelfUser(payload || {}));
  } catch (e) {
    return handleApiError(e);
  }
}

function getCurrentUser(payloadOrEmail) {
  try {
    var c = _ctx_();
    var clientEmail =
      payloadOrEmail && typeof payloadOrEmail === 'object'
        ? payloadOrEmail._clientEmail
        : payloadOrEmail;
    var adminPin =
      payloadOrEmail && typeof payloadOrEmail === 'object'
        ? payloadOrEmail._adminPin
        : '';
    return okResponse(c.auth.requireUser('USER', clientEmail, adminPin));
  } catch (e) {
    return handleApiError(e);
  }
}

function verifyAdminPin(payload) {
  try {
    var c = _ctx_();
    var p = payload || {};
    return okResponse(c.auth.verifyAdminPin(p._clientEmail, p._adminPin || p.pin));
  } catch (e) {
    return handleApiError(e);
  }
}

function getItems(filter) {
  try {
    var c = _ctx_();
    var f = filter || {};
    c.auth.requireUser('USER', f._clientEmail);
    return okResponse(c.items.getItems(f));
  } catch (e) {
    return handleApiError(e);
  }
}

function getStockList(query) {
  try {
    var c = _ctx_();
    var q = query || {};
    c.auth.requireUser('USER', q._clientEmail);
    return okResponse(c.stock.getStockList(q));
  } catch (e) {
    return handleApiError(e);
  }
}

function getStockDetail(itemId, clientEmail) {
  try {
    var c = _ctx_();
    c.auth.requireUser('USER', clientEmail);
    return okResponse(c.stock.getStockDetail(itemId));
  } catch (e) {
    return handleApiError(e);
  }
}

function submitInbound(payload) {
  try {
    var c = _ctx_();
    var p = payload || {};
    var user = c.auth.requireUser('USER', p._clientEmail);
    return okResponse(c.txns.submitInbound(p, user));
  } catch (e) {
    return handleApiError(e);
  }
}

function submitOutbound(payload) {
  try {
    var c = _ctx_();
    var p = payload || {};
    var user = c.auth.requireUser('USER', p._clientEmail);
    return okResponse(c.txns.submitOutbound(p, user));
  } catch (e) {
    return handleApiError(e);
  }
}

function getTransactions(query) {
  try {
    var c = _ctx_();
    var q = query || {};
    c.auth.requireUser('USER', q._clientEmail);
    return okResponse(c.txns.getTransactions(q));
  } catch (e) {
    return handleApiError(e);
  }
}

// --- Item creation (USER + ADMIN allowed per workflow decision, with duplicate name+spec guard) ---

function createItem(payload) {
  try {
    var c = _ctx_();
    var p = payload || {};
    var user = c.auth.requireUser('USER', p._clientEmail);
    return okResponse(c.items.createItem(p, user));
  } catch (e) {
    return handleApiError(e);
  }
}

function uploadItemPhoto(payload) {
  try {
    var c = _ctx_();
    var p = payload || {};
    c.auth.requireUser('USER', p._clientEmail);
    return okResponse(c.items.updateItemPhoto(p));
  } catch (e) {
    return handleApiError(e);
  }
}

function getItemPhotoDataUrl(payload) {
  try {
    var c = _ctx_();
    var p = payload || {};
    c.auth.requireUser('USER', p._clientEmail);
    // SEC-002: Strictly accept itemId only (ignore any client-supplied fileId)
    return okResponse(c.items.getItemPhotoDataUrl(p.itemId));
  } catch (e) {
    return handleApiError(e);
  }
}

// --- ADMIN-only APIs (Server Session ADMIN or @gmail.com ADMIN + Settings.ADMIN_PIN) ---

function updateItem(payload) {
  try {
    var c = _ctx_();
    var p = payload || {};
    c.auth.requireUser('ADMIN', p._clientEmail, p._adminPin);
    return okResponse(c.items.updateItem(p));
  } catch (e) {
    return handleApiError(e);
  }
}

function deactivateItem(itemId, auth) {
  try {
    var c = _ctx_();
    var a = auth || {};
    c.auth.requireUser('ADMIN', a._clientEmail, a._adminPin);
    return okResponse(c.items.deactivateItem(itemId));
  } catch (e) {
    return handleApiError(e);
  }
}

function createOpening(payload) {
  try {
    var c = _ctx_();
    var p = payload || {};
    var admin = c.auth.requireUser('ADMIN', p._clientEmail, p._adminPin);
    return okResponse(c.txns.createOpening(p, admin));
  } catch (e) {
    return handleApiError(e);
  }
}

function submitAdjustment(payload) {
  try {
    var c = _ctx_();
    var p = payload || {};
    var admin = c.auth.requireUser('ADMIN', p._clientEmail, p._adminPin);
    return okResponse(c.txns.submitAdjustment(p, admin));
  } catch (e) {
    return handleApiError(e);
  }
}

function reverseTransaction(payload) {
  try {
    var c = _ctx_();
    var p = payload || {};
    var admin = c.auth.requireUser('ADMIN', p._clientEmail, p._adminPin);
    return okResponse(c.txns.reverseTransaction(p, admin));
  } catch (e) {
    return handleApiError(e);
  }
}

function rebuildStock(auth) {
  try {
    var c = _ctx_();
    var a = auth || {};
    c.auth.requireUser('ADMIN', a._clientEmail, a._adminPin);
    return okResponse(c.stock.rebuildAllStock());
  } catch (e) {
    return handleApiError(e);
  }
}

function exportInventory(auth) {
  try {
    var c = _ctx_();
    var a = auth || {};
    c.auth.requireUser('ADMIN', a._clientEmail, a._adminPin);
    return okResponse({
      stock: c.stock.getStockList({ page: 1, pageSize: 1000 }).items,
      transactions: c.txns.getTransactions({ page: 1, pageSize: 5000 }).items,
    });
  } catch (e) {
    return handleApiError(e);
  }
}

function getInventoryRecords(auth) {
  try {
    var c = _ctx_();
    var a = auth || {};
    c.auth.requireUser('ADMIN', a._clientEmail, a._adminPin);
    return okResponse(c.store.getAllRecords('Inventory').reverse().slice(0, 100));
  } catch (e) {
    return handleApiError(e);
  }
}

function recordInventoryCount(payload) {
  try {
    var c = _ctx_();
    var p = payload || {};
    var admin = c.auth.requireUser('ADMIN', p._clientEmail, p._adminPin);
    return okResponse(c.inventory.recordCount(p, admin));
  } catch (e) {
    return handleApiError(e);
  }
}

function applyInventoryAdjustment(payload) {
  try {
    var c = _ctx_();
    var p = payload || {};
    var admin = c.auth.requireUser('ADMIN', p._clientEmail, p._adminPin);
    return okResponse(
      c.inventory.applyAdjustmentFromCount(p.inventoryId, p.requestId, admin)
    );
  } catch (e) {
    return handleApiError(e);
  }
}
