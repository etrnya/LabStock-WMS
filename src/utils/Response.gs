/**
 * Unified API Response & Fail-Closed Domain Error (PRD §7 & §10).
 */

function WmsError(code, message, details) {
  this.name = 'WmsError';
  this.code = code;
  this.message = message;
  this.details = details || null;
}
WmsError.prototype = Object.create(Error.prototype);
WmsError.prototype.constructor = WmsError;

function sanitizeForGas_(value) {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) {
    return typeof formatTaipeiIso === 'function' ? formatTaipeiIso(value) : value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map(sanitizeForGas_);
  }
  if (typeof value === 'object') {
    var out = {};
    var keys = Object.keys(value);
    for (var i = 0; i < keys.length; i++) {
      out[keys[i]] = sanitizeForGas_(value[keys[i]]);
    }
    return out;
  }
  return value;
}

function okResponse(data) {
  return {
    success: true,
    data: data !== undefined ? sanitizeForGas_(data) : {},
    error: null,
  };
}

function errorResponse(code, message, details) {
  var errObj = {
    code: String(code || 'WRITE_FAILED'),
    message: String(message || '系統發生錯誤，請稍後再試。'),
  };
  if (details && typeof details === 'object') {
    errObj.details = details;
  }
  return {
    success: false,
    data: null,
    error: errObj,
  };
}

function handleApiError(err) {
  if (err && err.name === 'WmsError') {
    return errorResponse(err.code, err.message, err.details);
  }
  // Never leak raw stack traces or spreadsheet IDs to frontend (PRD §10)
  return errorResponse('WRITE_FAILED', '系統處理發生異常，請聯絡管理者檢查。');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    WmsError: WmsError,
    okResponse: okResponse,
    errorResponse: errorResponse,
    handleApiError: handleApiError,
  };
}
