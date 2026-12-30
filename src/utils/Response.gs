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

function okResponse(data) {
  return {
    success: true,
    data: data !== undefined ? data : {},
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
