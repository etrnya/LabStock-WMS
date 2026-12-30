const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const FRONTEND_DIR = path.join(ROOT, 'src', 'frontend');
const CODE_GS = path.join(ROOT, 'src', 'Code.gs');

test('Frontend security: zero innerHTML and zero hardcoded spreadsheet/script IDs', () => {
  const files = fs.readdirSync(FRONTEND_DIR).filter((f) => f.endsWith('.html'));
  assert.equal(files.length, 4);
  for (const f of files) {
    const content = fs.readFileSync(path.join(FRONTEND_DIR, f), 'utf8');
    assert.equal(content.includes('innerHTML'), false, `Forbidden innerHTML in ${f}`);
    assert.equal(content.includes('16Pd3YmgBq'), false, `Hardcoded spreadsheet ID in ${f}`);
    assert.equal(content.includes('1Q2JRdb7CW'), false, `Hardcoded script ID in ${f}`);
  }
});

test('Frontend pages & API contract: all 6 pages present and every callApi() exists in Code.gs', () => {
  const components = fs.readFileSync(path.join(FRONTEND_DIR, 'Components.html'), 'utf8');
  for (const page of ['page-home', 'page-stock', 'page-inbound', 'page-outbound', 'page-history', 'page-admin']) {
    assert.equal(components.includes(`id="${page}"`), true, `Missing ${page}`);
  }

  const js = fs.readFileSync(path.join(FRONTEND_DIR, 'JavaScript.html'), 'utf8');
  const codeGs = fs.readFileSync(CODE_GS, 'utf8');
  const matches = [...js.matchAll(/callApi\(\s*'([a-zA-Z0-9_]+)'/g)].map((m) => m[1]);
  const uniqueApis = [...new Set(matches)];
  assert.ok(uniqueApis.length >= 10, 'Expected at least 10 backend API calls');
  for (const api of uniqueApis) {
    assert.equal(
      codeGs.includes(`function ${api}(`),
      true,
      `Frontend calls '${api}' which is not defined in src/Code.gs`
    );
  }
});
