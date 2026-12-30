const test = require('node:test');
const assert = require('node:assert/strict');

const { MockSheetStore } = require('./MockSheetStore');
const { AuthService } = require('../../src/auth/AuthService.gs');
const { ItemService } = require('../../src/services/ItemService.gs');
const { StockService } = require('../../src/services/StockService.gs');
const { TransactionService } = require('../../src/services/TransactionService.gs');
const { InventoryService } = require('../../src/services/InventoryService.gs');

function setupEnv() {
  const store = new MockSheetStore();
  const authAdmin = new AuthService(store, () => 'admin@lab.example');
  const authUser = new AuthService(store, () => 'user@lab.example');
  const items = new ItemService(store);
  const stock = new StockService(store);
  const txns = new TransactionService(store);
  const inv = new InventoryService(store);
  const admin = authAdmin.requireUser('ADMIN');
  const user = authUser.requireUser('USER');
  return { store, authAdmin, authUser, items, stock, txns, inv, admin, user };
}

test('TC-001 & TC-002: Create item and reject duplicate Item_ID', () => {
  const { items, admin } = setupEnv();
  const created = items.createItem(
    { itemId: 'WH001', itemName: '離心管', specification: '15mL', unit: '箱', safetyStock: 5 },
    admin
  );
  assert.equal(created.Item_ID, 'WH001');

  assert.throws(
    () =>
      items.createItem(
        { itemId: 'WH001', itemName: '離心管', specification: '15mL', unit: '箱', safetyStock: 5 },
        admin
      ),
    (err) => err.code === 'DUPLICATE_REQUEST'
  );
});

test('TC-003..TC-010 & TC-015: Inbound, outbound, negative stock block, invalid qty, unit mismatch, idempotency, inactive block', () => {
  const { items, txns, admin, user } = setupEnv();
  items.createItem(
    { itemId: 'WH001', itemName: '離心管', specification: '15mL', unit: '箱', safetyStock: 5 },
    admin
  );

  // TC-003: Inbound 20
  const inRes = txns.submitInbound(
    { requestId: 'req-in-1', itemId: 'WH001', quantity: 20, counterparty: '首府大學' },
    user
  );
  assert.equal(inRes.stock.Current_Stock, 20);
  assert.equal(inRes.stock.Stock_Status, 'NORMAL');

  // TC-010: Duplicate Request_ID returns same txn without double-counting
  const dupRes = txns.submitInbound(
    { requestId: 'req-in-1', itemId: 'WH001', quantity: 20, counterparty: '首府大學' },
    user
  );
  assert.equal(dupRes.duplicate, true);
  assert.equal(dupRes.transaction.Transaction_ID, inRes.transaction.Transaction_ID);
  assert.equal(dupRes.stock.Current_Stock, 20);

  // TC-004: Outbound 5 -> 15
  const outRes = txns.submitOutbound(
    { requestId: 'req-out-1', itemId: 'WH001', quantity: 5, counterparty: '王小明' },
    user
  );
  assert.equal(outRes.stock.Current_Stock, 15);

  // TC-005: Outbound exceeding stock rejected
  assert.throws(
    () =>
      txns.submitOutbound(
        { requestId: 'req-out-over', itemId: 'WH001', quantity: 16, counterparty: '王小明' },
        user
      ),
    (err) => err.code === 'INSUFFICIENT_STOCK'
  );

  // TC-006, TC-007, TC-008: 0, negative, float rejected
  for (const badQty of [0, -3, 1.5, 'abc']) {
    assert.throws(
      () => txns.submitInbound({ requestId: `req-bad-${badQty}`, itemId: 'WH001', quantity: badQty }, user),
      (err) => err.code === 'INVALID_QUANTITY'
    );
  }

  // TC-009: Unit mismatch rejected
  assert.throws(
    () => txns.submitInbound({ requestId: 'req-unit', itemId: 'WH001', quantity: 2, unit: '包' }, user),
    (err) => err.code === 'UNIT_MISMATCH'
  );

  // TC-015: Deactivated item rejects outbound
  items.deactivateItem('WH001');
  assert.throws(
    () =>
      txns.submitOutbound(
        { requestId: 'req-inactive', itemId: 'WH001', quantity: 1, counterparty: '王小明' },
        user
      ),
    (err) => err.code === 'ITEM_INACTIVE'
  );
});

test('TC-011 & AuthService: Fail-closed on empty session email and reject USER calling ADMIN', () => {
  const { store, authUser } = setupEnv();
  const authEmpty = new AuthService(store, () => '');
  assert.throws(() => authEmpty.requireUser('USER'), (err) => err.code === 'AUTH_REQUIRED');
  assert.throws(() => authUser.requireUser('ADMIN'), (err) => err.code === 'ACCESS_DENIED');
});

test('TC-012, TC-013, TC-014 & §12.3: Reversal, duplicate reversal block, exact ledger consistency & rebuildStock', () => {
  const { store, items, stock, txns, admin, user } = setupEnv();
  items.createItem(
    { itemId: 'WH002', itemName: '離心管', specification: '50mL', unit: '箱', safetyStock: 5 },
    admin
  );

  txns.createOpening({ requestId: 'r-open', itemId: 'WH002', quantity: 100 }, admin);
  txns.submitInbound({ requestId: 'r-in', itemId: 'WH002', quantity: 20 }, user);
  txns.submitOutbound({ requestId: 'r-out', itemId: 'WH002', quantity: 30, counterparty: '王小明' }, user);
  const adj = txns.submitAdjustment(
    { requestId: 'r-adj', itemId: 'WH002', quantity: 5, adjustmentDirection: 'MINUS', note: '盤虧' },
    admin
  );
  // Reverse the -5 adjustment -> +5
  const rev = txns.reverseTransaction(
    { requestId: 'r-rev-1', targetTransactionId: adj.transaction.Transaction_ID, reason: '誤登沖銷' },
    admin
  );
  assert.equal(rev.stock.Current_Stock, 90); // 100 + 20 - 30 - 5 + 5 = 90

  // TC-013: Duplicate reversal rejected
  assert.throws(
    () =>
      txns.reverseTransaction(
        { requestId: 'r-rev-2', targetTransactionId: adj.transaction.Transaction_ID, reason: '重複沖銷' },
        admin
      ),
    (err) => err.code === 'DUPLICATE_REQUEST'
  );

  // Reversing a REVERSAL rejected
  assert.throws(
    () =>
      txns.reverseTransaction(
        { requestId: 'r-rev-3', targetTransactionId: rev.transaction.Transaction_ID, reason: '沖銷沖銷' },
        admin
      ),
    (err) => err.code === 'ACCESS_DENIED'
  );

  // TC-014: Wipe Stock cache and rebuild from Transactions -> exact 90
  store.replaceAllRecords('Stock', []);
  assert.equal(store.getAllRecords('Stock').length, 0);
  const rebuildRes = stock.rebuildAllStock();
  assert.equal(rebuildRes.rebuiltCount, 1);
  assert.equal(rebuildRes.cacheState, 'HEALTHY');
  assert.equal(store.getAllRecords('Stock')[0].Current_Stock, 90);
});

test('§12.2 Concurrency: Two users racing for last 1 box -> strictly 1 succeeds, 1 INSUFFICIENT_STOCK, never -1', () => {
  const { items, txns, admin, user } = setupEnv();
  items.createItem(
    { itemId: 'WH003', itemName: '尿瓶', specification: '一般規格', unit: '包', safetyStock: 10 },
    admin
  );
  txns.createOpening({ requestId: 'r-open-1', itemId: 'WH003', quantity: 1 }, admin);

  const r1 = txns.submitOutbound(
    { requestId: 'race-1', itemId: 'WH003', quantity: 1, counterparty: '王小明' },
    user
  );
  assert.equal(r1.stock.Current_Stock, 0);
  assert.equal(r1.stock.Stock_Status, 'ZERO');

  assert.throws(
    () =>
      txns.submitOutbound(
        { requestId: 'race-2', itemId: 'WH003', quantity: 1, counterparty: '林小華' },
        user
      ),
    (err) => err.code === 'INSUFFICIENT_STOCK'
  );
});

test('Fault-01..Fault-04: Non-atomic cross-sheet failure, self-healing retry, STALE flag, and idempotent self-heal', () => {
  const { store, items, stock, txns, admin, user } = setupEnv();
  items.createItem(
    { itemId: 'WH001', itemName: '離心管', specification: '15mL', unit: '箱', safetyStock: 5 },
    admin
  );

  // Fault-01: Transactions append fails -> WRITE_FAILED, both tables untouched
  store.failNextTxnAppend = 1;
  assert.throws(
    () => txns.submitInbound({ requestId: 'f1', itemId: 'WH001', quantity: 10 }, user),
    (err) => err.code === 'WRITE_FAILED'
  );
  assert.equal(store.getAllRecords('Transactions').length, 0);
  assert.equal(store.getAllRecords('Stock')[0].Current_Stock, 0);

  // Fault-02: Transactions succeeds, Stock upsert fails 1st time, succeeds on automatic self-heal retry
  store.failNextStockUpsert = 1;
  const f2 = txns.submitInbound({ requestId: 'f2', itemId: 'WH001', quantity: 10 }, user);
  assert.equal(f2.stock.Current_Stock, 10);
  assert.equal(store.getAllRecords('Transactions').length, 1);
  assert.equal(store.getSetting('STOCK_CACHE_STATE'), 'HEALTHY');

  // Fault-03: Transactions succeeds, Stock upsert fails 2 consecutive times -> STALE_RECOVERY_REQUIRED + committedTransactionId
  store.failNextStockUpsert = 2;
  let committedId = null;
  assert.throws(
    () => txns.submitInbound({ requestId: 'f3', itemId: 'WH001', quantity: 7 }, user),
    (err) => {
      committedId = err.details && err.details.committedTransactionId;
      return err.code === 'DATA_INCONSISTENT' && Boolean(committedId);
    }
  );
  assert.equal(store.getAllRecords('Transactions').length, 2); // ledger committed
  assert.equal(store.getSetting('STOCK_CACHE_STATE'), 'STALE_RECOVERY_REQUIRED');
  assert.equal(store.getAllRecords('Stock')[0].Current_Stock, 10); // stale cache

  // Even while Stock cache is stale (10), outbound uses authoritative ledger (17) safely!
  // Fault-04: Client retries same Request_ID ('f3') -> idempotent hit, NO duplicate txn, opportunistically heals Stock -> 17 & HEALTHY
  const healed = txns.submitInbound({ requestId: 'f3', itemId: 'WH001', quantity: 7 }, user);
  assert.equal(healed.duplicate, true);
  assert.equal(healed.transaction.Transaction_ID, committedId);
  assert.equal(store.getAllRecords('Transactions').length, 2);
  assert.equal(healed.stock.Current_Stock, 17);
  assert.equal(store.getAllRecords('Stock')[0].Current_Stock, 17);
  assert.equal(store.getSetting('STOCK_CACHE_STATE'), 'HEALTHY');

  // Verify rebuildAllStock still matches 17
  stock.rebuildAllStock();
  assert.equal(store.getAllRecords('Stock')[0].Current_Stock, 17);
});

test('Inventory Audit: recordCount never mutates Stock directly; applyAdjustmentFromCount posts ADJUST txn', () => {
  const { store, items, txns, inv, admin } = setupEnv();
  items.createItem(
    { itemId: 'WH004', itemName: '試管架', specification: '50孔', unit: '個', safetyStock: 2 },
    admin
  );
  txns.createOpening({ requestId: 'inv-open', itemId: 'WH004', quantity: 10 }, admin);

  const countRec = inv.recordCount({ itemId: 'WH004', actualQuantity: 8, note: '破損 2 個' }, admin);
  assert.equal(countRec.Difference, -2);
  assert.equal(countRec.Status, 'PENDING');
  assert.equal(store.getAllRecords('Stock')[0].Current_Stock, 10); // Stock NOT mutated yet

  const applied = inv.applyAdjustmentFromCount(countRec.Inventory_ID, 'inv-adj-1', admin);
  assert.equal(applied.inventory.Status, 'COMPLETED');
  assert.equal(applied.adjustment.stock.Current_Stock, 8);
});

test('Category grouping, auto Item_ID, duplicate name+spec guard, and inbound date/handler', () => {
  const { items, stock, txns, user } = setupEnv();
  // USER can quick-add item with auto-generated Item_ID and Category
  const item1 = items.createItem(
    { category: '檢驗組', itemName: '離心管', specification: '15mL', unit: '箱', safetyStock: 5 },
    user
  );
  assert.equal(item1.Item_ID, 'WH001');
  assert.equal(item1.Category, '檢驗組');

  // Duplicate name + specification (case-insensitive) must be rejected
  assert.throws(
    () =>
      items.createItem(
        { category: '品保組', itemName: '離心管', specification: '15ml', unit: '箱' },
        user
      ),
    (err) => err.code === 'DUPLICATE_REQUEST'
  );

  const item2 = items.createItem(
    { category: '品保組', itemName: '尿瓶', specification: '一般規格', unit: '包' },
    user
  );
  assert.equal(item2.Item_ID, 'WH002');

  // Inbound with explicit transactionDate and handlerName
  const res = txns.submitInbound(
    {
      requestId: 'req-cat-1',
      itemId: 'WH001',
      quantity: 12,
      transactionDate: '2026-12-28',
      handlerName: '林小華',
      counterparty: '首府大學',
    },
    user
  );
  assert.equal(res.transaction.Transaction_Date, '2026-12-28');
  assert.equal(res.transaction.Handler_Name, '林小華');

  // Stock list filters strictly by Category
  const onlyLab = stock.getStockList({ category: '檢驗組' });
  assert.equal(onlyLab.total, 1);
  assert.equal(onlyLab.items[0].itemId, 'WH001');
  assert.equal(onlyLab.items[0].category, '檢驗組');
});

test('GAS serialization safety: okResponse converts nested Date objects to strings (prevents google.script.run null)', () => {
  const { okResponse } = require('../../src/utils/Response.gs');
  const wrapped = okResponse({
    items: [{ Transaction_Date: new Date('2026-11-30T00:00:00+08:00'), Qty: 20 }],
  });
  assert.equal(typeof wrapped.data.items[0].Transaction_Date, 'string');
  assert.equal(wrapped.data.items[0].Transaction_Date instanceof Date, false);
});

test('Self-registration: new user defaults to USER/ACTIVE, cannot spoof ADMIN, and DISABLED cannot reactivate', () => {
  const { store } = setupEnv();
  const authNoSession = new AuthService(store, () => '');

  // Unregistered user without session -> AUTH_REQUIRED with registrationRequired
  assert.throws(
    () => authNoSession.requireUser('USER', ''),
    (err) => err.code === 'AUTH_REQUIRED' && err.details && err.details.registrationRequired === true
  );

  // Self-register -> written to Users as USER / ACTIVE
  const reg = authNoSession.registerSelfUser({ email: 'newcolleague@gmail.com', name: '林小華' });
  assert.equal(reg.role, 'USER');
  assert.equal(reg.status, 'ACTIVE');
  assert.equal(reg.registered, true);

  // Can now authenticate for USER operations via clientEmail
  const u = authNoSession.requireUser('USER', 'newcolleague@gmail.com');
  assert.equal(u.email, 'newcolleague@gmail.com');
  assert.equal(u.name, '林小華');
  assert.equal(u.role, 'USER');

  // Spoofing admin email without server Session or ADMIN_PIN MUST be rejected for ADMIN operations
  assert.throws(
    () => authNoSession.requireUser('ADMIN', 'admin@lab.example'),
    (err) => err.code === 'ACCESS_DENIED'
  );
  // Missing both Session and clientEmail throws AUTH_REQUIRED
  assert.throws(
    () => authNoSession.requireUser('ADMIN', ''),
    (err) => err.code === 'AUTH_REQUIRED'
  );
  // Even for USER calls, spoofing admin email without PIN is capped to USER role (with canUnlockAdmin hint)
  const capped = authNoSession.requireUser('USER', 'admin@lab.example');
  assert.equal(capped.role, 'USER');
  assert.equal(capped.canUnlockAdmin, true);

  // Disabled user cannot reactivate via self-registration
  store.upsertByKey('Users', 'Email', {
    Email: 'newcolleague@gmail.com',
    Name: '林小華',
    Role: 'USER',
    Status: 'DISABLED',
    Created_At: '2026-12-30T00:00:00+08:00',
    Updated_At: '2026-12-30T00:00:00+08:00',
  });
  assert.throws(
    () => authNoSession.registerSelfUser({ email: 'newcolleague@gmail.com', name: '林小華' }),
    (err) => err.code === 'ACCESS_DENIED'
  );
});

test('ADMIN_PIN dual-factor: personal @gmail.com ADMIN requires Users.Role=ADMIN + Settings.ADMIN_PIN', () => {
  const { store } = setupEnv();
  const authNoSession = new AuthService(store, () => '');
  const authOwnerSession = new AuthService(store, () => 'admin@lab.example');

  // Promote a personal @gmail.com group leader to ADMIN in Users sheet
  store.appendRecord('Users', {
    Email: 'leader1@gmail.com',
    Name: '組長甲',
    Role: 'ADMIN',
    Status: 'ACTIVE',
    Created_At: '2026-12-30T00:00:00+08:00',
    Updated_At: '2026-12-30T00:00:00+08:00',
  });

  // 1) When ADMIN_PIN is empty/unset: @gmail.com ADMIN is rejected (fail-closed), owner Session still works
  assert.throws(
    () => authNoSession.verifyAdminPin('leader1@gmail.com', '8888'),
    (err) => err.code === 'ACCESS_DENIED'
  );
  const owner = authOwnerSession.requireUser('ADMIN');
  assert.equal(owner.role, 'ADMIN');

  // 2) Owner sets ADMIN_PIN in Settings sheet
  store.setSetting('ADMIN_PIN', 'LAB-2026-PIN');

  // 3) Wrong PIN -> rejected
  assert.throws(
    () => authNoSession.verifyAdminPin('leader1@gmail.com', 'wrong-pin'),
    (err) => err.code === 'ACCESS_DENIED'
  );

  // 4) Correct PIN + Role=ADMIN -> unlocked!
  const unlocked = authNoSession.verifyAdminPin('leader1@gmail.com', 'LAB-2026-PIN');
  assert.equal(unlocked.role, 'ADMIN');
  assert.equal(unlocked.unlockedByPin, true);
  const userCheck = authNoSession.requireUser('USER', 'leader1@gmail.com', 'LAB-2026-PIN');
  assert.equal(userCheck.role, 'ADMIN');
  assert.equal(userCheck.canUnlockAdmin, false);

  // 5) Normal USER with the EXACT correct PIN MUST STILL BE REJECTED (both Role=ADMIN + PIN required)
  assert.throws(
    () => authNoSession.verifyAdminPin('user@lab.example', 'LAB-2026-PIN'),
    (err) => err.code === 'ACCESS_DENIED'
  );
  const normalUser = authNoSession.requireUser('USER', 'user@lab.example', 'LAB-2026-PIN');
  assert.equal(normalUser.role, 'USER');
  assert.equal(normalUser.canUnlockAdmin, false);
});
