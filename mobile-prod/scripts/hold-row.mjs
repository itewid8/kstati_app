import assert from 'node:assert/strict';

// Реальное удержание одной строки, включая отпускание. Не подменяем обработчики React.
export async function holdRow(page, row) {
  await row.scrollIntoViewIfNeeded();
  const rect = await row.boundingBox();
  assert.ok(rect && rect.width && rect.height, 'Строка не видна');
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }],
    });
    await page.waitForTimeout(560);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(200);
  } finally {
    await cdp.detach();
  }
}
