/**
 * Server-side Authentication, Self-Service USER Registration & Role Authorization.
 *
 * Security Invariant:
 * - ADMIN operations ALWAYS require trusted server-side Session email (never clientEmail).
 * - Self-registration ALWAYS assigns Role='USER', Status='ACTIVE' and cannot reactivate DISABLED users.
 * - For consumer @gmail.com deployments where GAS hides Session email for non-owners,
 *   USER-level operations allow registered clientEmail verified against active Users sheet (capped at USER role).
 */

var _resAuth = typeof require === 'function' ? require('../utils/Response.gs') : null;
var _idAuth = typeof require === 'function' ? require('../utils/IDGenerator.gs') : null;
var _WmsErrorAuth = _resAuth ? _resAuth.WmsError : WmsError;
var _formatIsoAuth = _idAuth ? _idAuth.formatTaipeiIso : formatTaipeiIso;

var EMAIL_REGEX_ = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

AuthService.prototype._findUserByEmail = function (email) {
  var norm = String(email || '').trim().toLowerCase();
  if (!norm) return null;
  var users = this.store.getAllRecords('Users');
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].Email || '').trim().toLowerCase() === norm) {
      return users[i];
    }
  }
  return null;
};

AuthService.prototype.registerSelfUser = function (payload) {
  var self = this;
  var sessionEmail = String(this.getActiveEmailFn() || '').trim().toLowerCase();
  var submittedEmail = String((payload && payload.email) || '').trim().toLowerCase();
  var email = sessionEmail || submittedEmail;
  var name = String((payload && payload.name) || '').trim();

  if (!email || !EMAIL_REGEX_.test(email)) {
    throw new _WmsErrorAuth('INVALID_QUANTITY', '請輸入有效的 Google 帳號 Email。');
  }
  if (!name || name.length > 60) {
    throw new _WmsErrorAuth('INVALID_QUANTITY', '請輸入您的姓名（1～60 字）。');
  }

  return this.store.withLock(function () {
    var existing = self._findUserByEmail(email);
    if (existing) {
      if (String(existing.Status || '').toUpperCase() !== 'ACTIVE') {
        throw new _WmsErrorAuth('ACCESS_DENIED', '此帳號已被管理者停用，無法重新啟用。');
      }
      var existingRole = String(existing.Role || 'USER').toUpperCase();
      // Never elevate via self-registration; if not server-verified session, cap returned role to USER
      var effectiveRole = sessionEmail && existingRole === 'ADMIN' ? 'ADMIN' : 'USER';
      return {
        email: email,
        name: String(existing.Name || name),
        role: effectiveRole,
        status: 'ACTIVE',
        registered: false,
      };
    }

    var now = _formatIsoAuth();
    var newUser = {
      Email: email,
      Name: name,
      Role: 'USER',
      Status: 'ACTIVE',
      Created_At: now,
      Updated_At: now,
    };
    self.store.appendRecord('Users', newUser);
    return {
      email: email,
      name: name,
      role: 'USER',
      status: 'ACTIVE',
      registered: true,
    };
  });
};

AuthService.prototype.requireUser = function (requiredRole, clientEmail) {
  var sessionEmail = String(this.getActiveEmailFn() || '').trim().toLowerCase();
  var fallbackEmail = String(clientEmail || '').trim().toLowerCase();

  // ADMIN strictly requires server-trusted Session email (prevents impersonation)
  if (requiredRole === 'ADMIN') {
    if (!sessionEmail) {
      throw new _WmsErrorAuth(
        'AUTH_REQUIRED',
        '管理者操作必須透過伺服器端 Google 帳號驗證。'
      );
    }
    var adminRow = this._findUserByEmail(sessionEmail);
    if (!adminRow || String(adminRow.Status || '').toUpperCase() !== 'ACTIVE') {
      throw new _WmsErrorAuth('ACCESS_DENIED', '您的帳號尚未開通或已停用。');
    }
    if (String(adminRow.Role || '').toUpperCase() !== 'ADMIN') {
      throw new _WmsErrorAuth('ACCESS_DENIED', '此操作僅限管理者 (ADMIN) 執行。');
    }
    return {
      email: sessionEmail,
      name: String(adminRow.Name || sessionEmail),
      role: 'ADMIN',
      status: 'ACTIVE',
    };
  }

  // USER-level operations: prefer server Session email, fallback to registered clientEmail
  var effectiveEmail = sessionEmail || fallbackEmail;
  if (!effectiveEmail) {
    throw new _WmsErrorAuth(
      'AUTH_REQUIRED',
      '請先完成基本資料登記（填寫 Email 與姓名）後再開始使用。',
      { registrationRequired: true, sessionEmail: '' }
    );
  }

  var found = this._findUserByEmail(effectiveEmail);
  if (!found) {
    throw new _WmsErrorAuth(
      'AUTH_REQUIRED',
      '首次使用請先填寫您的 Email 與姓名完成登記。',
      { registrationRequired: true, sessionEmail: sessionEmail }
    );
  }
  if (String(found.Status || '').toUpperCase() !== 'ACTIVE') {
    throw new _WmsErrorAuth('ACCESS_DENIED', '您的帳號已停用，請聯絡倉庫管理者。');
  }

  var storedRole = String(found.Role || '').toUpperCase();
  if (storedRole !== 'USER' && storedRole !== 'ADMIN') {
    throw new _WmsErrorAuth('ACCESS_DENIED', '無效的使用者角色設定。');
  }

  // Only grant ADMIN badge/capabilities when verified by server Session email
  var effectiveRole = sessionEmail && storedRole === 'ADMIN' ? 'ADMIN' : 'USER';
  return {
    email: effectiveEmail,
    name: String(found.Name || effectiveEmail),
    role: effectiveRole,
    status: 'ACTIVE',
  };
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { AuthService: AuthService };
}
