const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { MockSheetStore } = require('./MockSheetStore');
const { MockMediaStore } = require('./MockMediaStore');
const { ItemService } = require('../../src/services/ItemService.gs');

const SRC_DIR = path.join(__dirname, '..', '..', 'src');

test('SEC-004 Backport: Internal setup/migrate/dropdown/include functions are private (trailing underscore)', () => {
  const codeSrc = fs.readFileSync(path.join(SRC_DIR, 'Code.gs'), 'utf8');
  const configSrc = fs.readFileSync(path.join(SRC_DIR, 'Config.gs'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(SRC_DIR, 'frontend', 'Index.html'), 'utf8');

  const forbidden = [
    'include',
    'setupWarehouseDatabase',
    'applySheetDropdowns',
    'migrateWarehouseSchema',
  ];
  for (const name of forbidden) {
    const re = new RegExp(`^function\\s+${name}\\s*\\(`, 'm');
    assert.doesNotMatch(codeSrc, re, `Code.gs must not expose public ${name}()`);
    assert.doesNotMatch(configSrc, re, `Config.gs must not expose public ${name}()`);
  }

  // Config.gs may expose ONLY owner-gated adminMigrateDatabase(); all other helpers must end with "_"
  const configFns = [...configSrc.matchAll(/^function\s+([A-Za-z0-9_$]+)\s*\(/gm)].map((m) => m[1]);
  for (const fn of configFns) {
    if (fn === 'adminMigrateDatabase') continue;
    assert.ok(fn.endsWith('_'), `Config.gs top-level function "${fn}" must end with "_"`);
  }
  // Verify adminMigrateDatabase fails closed when Session active user is empty/missing
  const { adminMigrateDatabase } = require('../../src/Config.gs');
  assert.throws(() => adminMigrateDatabase(), /ACCESS_DENIED/);

  // Index.html must use include_()
  assert.doesNotMatch(indexHtml, /include\s*\(/);
  assert.match(indexHtml, /include_\s*\(/);
});

test('SEC-002 Backport: getItemPhotoDataUrl accepts itemId only & blocks Drive files outside MEDIA_FOLDER_ID', () => {
  const store = new MockSheetStore();
  const media = new MockMediaStore('wms_media_folder_ok');
  const items = new ItemService(store, media);

  media.seedExternalFile({
    fileId: 'external_private_file_9999',
    folderId: 'unrelated_private_folder',
  });

  store.appendRecord('Items', {
    Item_ID: 'WH901',
    Item_Name: 'Tampered Item',
    Specification: '10mL',
    Unit: '盒',
    Safety_Stock: 0,
    Status: 'ACTIVE',
    Category: '測試',
    Photo_File_ID: 'external_private_file_9999',
    Photo_URL: '',
  });
  store.appendRecord('Items', {
    Item_ID: 'WH902',
    Item_Name: 'Missing Photo File',
    Specification: '10mL',
    Unit: '盒',
    Safety_Stock: 0,
    Status: 'ACTIVE',
    Category: '測試',
    Photo_File_ID: 'nonexistent_file_0000',
    Photo_URL: '',
  });

  let extErr;
  let missErr;
  try {
    items.getItemPhotoDataUrl('WH901');
  } catch (e) {
    extErr = e;
  }
  try {
    items.getItemPhotoDataUrl('WH902');
  } catch (e) {
    missErr = e;
  }

  // Non-leaky identical error for external Drive IDOR and missing file
  assert.equal(extErr.code, 'MEDIA_NOT_FOUND');
  assert.equal(missErr.code, 'MEDIA_NOT_FOUND');
  assert.equal(extErr.message, missErr.message);

  // Code.gs static check: getItemPhotoDataUrl must NOT pass client-supplied p.fileId
  const codeSrc = fs.readFileSync(path.join(SRC_DIR, 'Code.gs'), 'utf8');
  const fnMatch = codeSrc.match(/function\s+getItemPhotoDataUrl\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  assert.ok(fnMatch, 'getItemPhotoDataUrl must exist in Code.gs');
  assert.doesNotMatch(fnMatch[0], /p\.fileId/);
  assert.match(fnMatch[0], /getItemPhotoDataUrl\(\s*p\.itemId\s*\)/);
});
