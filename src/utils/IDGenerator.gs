/**
 * Deterministic-format unique ID & Asia/Taipei ISO timestamp utilities.
 */

function randomHex8_() {
  if (typeof Utilities !== 'undefined' && Utilities.getUuid) {
    return Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase();
  }
  var chars = '0123456789ABCDEF';
  var out = '';
  for (var i = 0; i < 8; i++) {
    out += chars.charAt(Math.floor(Math.random() * 16));
  }
  return out;
}

function formatTaipeiIso(dateObj) {
  var d = dateObj instanceof Date ? dateObj : new Date();
  if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
    return Utilities.formatDate(d, 'Asia/Taipei', "yyyy-MM-dd'T'HH:mm:ss+08:00");
  }
  // Node.js / standard JS UTC+8 formatting
  var ms = d.getTime() + 8 * 3600 * 1000;
  var t = new Date(ms);
  var pad = function (n) {
    return n < 10 ? '0' + n : '' + n;
  };
  return (
    t.getUTCFullYear() +
    '-' +
    pad(t.getUTCMonth() + 1) +
    '-' +
    pad(t.getUTCDate()) +
    'T' +
    pad(t.getUTCHours()) +
    ':' +
    pad(t.getUTCMinutes()) +
    ':' +
    pad(t.getUTCSeconds()) +
    '+08:00'
  );
}

function formatTaipeiYmd_(dateObj) {
  return formatTaipeiIso(dateObj).slice(0, 10).replace(/-/g, '');
}

function generateTransactionId(dateObj) {
  return 'TXN-' + formatTaipeiYmd_(dateObj) + '-' + randomHex8_();
}

function generateInventoryId(dateObj) {
  return 'INV-' + formatTaipeiYmd_(dateObj) + '-' + randomHex8_();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    formatTaipeiIso: formatTaipeiIso,
    generateTransactionId: generateTransactionId,
    generateInventoryId: generateInventoryId,
  };
}
