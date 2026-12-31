const test = require('node:test');
const assert = require('node:assert/strict');

const { MockSheetStore } = require('./MockSheetStore');
const { MockMediaStore } = require('./MockMediaStore');
const { ItemService } = require('../../src/services/ItemService.gs');
const { StockService } = require('../../src/services/StockService.gs');

const TINY_JPEG_B64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString('base64');

test('Drive Photo: createItem with photo persists Photo_File_ID and surfaces in StockService.getStockList', () => {
  const store = new MockSheetStore();
  const media = new MockMediaStore();
  const items = new ItemService(store, media);
  const stock = new StockService(store);
  const user = { email: 'user@lab.example', name: '王小明', role: 'USER' };

  const created = items.createItem(
    {
      category: '檢驗組',
      itemName: '離心管',
      specification: '15mL',
      unit: '箱',
      safetyStock: 5,
      photo: {
        fileName: 'tube.jpg',
        mimeType: 'image/jpeg',
        base64Data: 'data:image/jpeg;base64,' + TINY_JPEG_B64,
      },
    },
    user
  );

  assert.ok(created.Photo_File_ID.startsWith('wms_drive_photo_'));
  assert.ok(created.Photo_URL.includes(created.Photo_File_ID));

  const listRes = stock.getStockList({ page: 1, pageSize: 50 });
  assert.equal(listRes.items.length, 1);
  assert.equal(listRes.items[0].photoFileId, created.Photo_File_ID);

  const dataUrlRes = media.getImageDataUrl(created.Photo_File_ID);
  assert.ok(dataUrlRes.dataUrl.startsWith('data:image/jpeg;base64,'));
});

test('Drive Photo: updateItemPhoto attaches/replaces photo on existing item & updateItem preserves it', () => {
  const store = new MockSheetStore();
  const media = new MockMediaStore();
  const items = new ItemService(store, media);
  const user = { email: 'user@lab.example', name: '王小明', role: 'USER' };

  const created = items.createItem(
    { category: '品保組', itemName: '手套', specification: 'M號', unit: '盒', safetyStock: 10 },
    user
  );
  assert.equal(created.Photo_File_ID, '');

  const withPhoto = items.updateItemPhoto({
    itemId: created.Item_ID,
    photo: {
      fileName: 'gloves.png',
      mimeType: 'image/png',
      base64Data: TINY_JPEG_B64,
    },
  });
  assert.ok(withPhoto.Photo_File_ID.startsWith('wms_drive_photo_'));

  // Updating safetyStock must NOT wipe out Photo_File_ID
  const edited = items.updateItem({ itemId: created.Item_ID, safetyStock: 20 });
  assert.equal(edited.Safety_Stock, 20);
  assert.equal(edited.Photo_File_ID, withPhoto.Photo_File_ID);
});

test('Drive Photo: rejects disallowed MIME types and >3MB payloads with INVALID_MEDIA', () => {
  const store = new MockSheetStore();
  const media = new MockMediaStore();
  const items = new ItemService(store, media);
  const user = { email: 'user@lab.example', name: '王小明', role: 'USER' };

  assert.throws(
    () =>
      items.createItem(
        {
          category: '檢驗組',
          itemName: '試管',
          specification: '10mL',
          unit: '盒',
          photo: { fileName: 'bad.svg', mimeType: 'image/svg+xml', base64Data: TINY_JPEG_B64 },
        },
        user
      ),
    (err) => err.code === 'INVALID_MEDIA'
  );

  const oversized = Buffer.alloc(3 * 1024 * 1024 + 128, 2).toString('base64');
  assert.throws(
    () =>
      items.createItem(
        {
          category: '檢驗組',
          itemName: '試管',
          specification: '10mL',
          unit: '盒',
          photo: { fileName: 'huge.jpg', mimeType: 'image/jpeg', base64Data: oversized },
        },
        user
      ),
    (err) => err.code === 'INVALID_MEDIA'
  );
});
