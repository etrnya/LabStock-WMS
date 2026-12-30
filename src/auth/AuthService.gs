/**
 * Server-side Authentication & Role Authorization (PRD §5.5 & §9.1).
 * Never trusts client-supplied email or role; fails closed on empty GAS Session email.
 */

var _resAuth = typeof require === 'function' ? require('../utils/Response.gs') : null;
var _WmsErrorAuth = _resAuth ? _resAuth.WmsError : WmsError;

function AuthService(store, getActiveEmailFn) {
  this.store = store;
  this.getActiveEmailFn =
    getActiveEmailFn ||
    function () {
      if (typeof Session !== 'undefined' && Session.getActiveUser) {
        return Session.getActiveUser().getEmail() || '';
      }
      return '';
    };
}

AuthService.prototype.requireUser = function (requiredRole) {
  var rawEmail = String(this.getActiveEmailFn() || '').trim().toLowerCase();
  if (!rawEmail) {
    throw new _WmsErrorAuth(
      'AUTH_REQUIRED',
      '無法從伺服器取得登入帳號，請確認已使用機關 Google Workspace 帳號登入。'
    );
  }

  var users = this.store.getAllRecords('Users');
  var found = null;
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].Email || '').trim().toLowerCase() === rawEmail) {
      found = users[i];
      break;
    }
  }

  if (!found || String(found.Status || '').toUpperCase() !== 'ACTIVE') {
    throw new _WmsErrorAuth(
      'ACCESS_DENIED',
      '您的帳號尚未開通或已停用，請聯絡倉庫管理者。'
    );
  }

  var role = String(found.Role || '').toUpperCase();
  if (requiredRole === 'ADMIN' && role !== 'ADMIN') {
    throw new _WmsErrorAuth('ACCESS_DENIED', '此操作僅限管理者 (ADMIN) 執行。');
  }
  if (role !== 'USER' && role !== 'ADMIN') {
    throw new _WmsErrorAuth('ACCESS_DENIED', '無效的使用者角色設定。');
  }

  return {
    email: rawEmail,
    name: String(found.Name || rawEmail),
    role: role,
    status: 'ACTIVE',
  };
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { AuthService: AuthService };
}
