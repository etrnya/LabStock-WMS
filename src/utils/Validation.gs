/**
 * Strict domain validation helpers (PRD §5 & §12.1).
 */

var _resMod = typeof require === 'function' ? require('./Response.gs') : null;
var _WmsErrorVal = _resMod ? _resMod.WmsError : WmsError;

function assertPositiveInteger(value, fieldName) {
  if (typeof value === 'boolean' || value === null || value === undefined || value === '') {
    throw new _WmsErrorVal('INVALID_QUANTITY', (fieldName || '數量') + '必須為正整數。');
  }
  var num = Number(value);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num <= 0) {
    throw new _WmsErrorVal('INVALID_QUANTITY', (fieldName || '數量') + '必須為大於 0 的整數。');
  }
  return num;
}

function assertNonNegativeInteger(value, fieldName) {
  if (typeof value === 'boolean' || value === null || value === undefined || value === '') {
    throw new _WmsErrorVal('INVALID_QUANTITY', (fieldName || '數值') + '必須為大於或等於 0 的整數。');
  }
  var num = Number(value);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0) {
    throw new _WmsErrorVal('INVALID_QUANTITY', (fieldName || '數值') + '必須為大於或等於 0 的整數。');
  }
  return num;
}

function assertNonEmptyString(value, code, message) {
  var s = String(value === null || value === undefined ? '' : value).trim();
  if (!s) {
    throw new _WmsErrorVal(code, message);
  }
  return s;
}

function sanitizeText(value, maxLen) {
  var s = String(value === null || value === undefined ? '' : value).trim();
  var limit = maxLen || 300;
  return s.length > limit ? s.slice(0, limit) : s;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    assertPositiveInteger: assertPositiveInteger,
    assertNonNegativeInteger: assertNonNegativeInteger,
    assertNonEmptyString: assertNonEmptyString,
    sanitizeText: sanitizeText,
  };
}
