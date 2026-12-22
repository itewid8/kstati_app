import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { keyboardOverlap, noteBarBottom, viewportOverlap } from '../screens/editors/components/revealMath';

describe('Панель форматирования заметки', () => {
  test('низ панели над клавиатурой при неизменной высоте страницы', () => {
    for (const [root, height] of [[844, 487], [640, 323]]) {
      const overlap = viewportOverlap(root, { height, offsetTop: 0 });
      assert.equal(root - noteBarBottom({ overlap, visible: true }, 4, 42), height - 4);
    }
  });

  test('браузер сдвигает видимую часть к курсору или сам уменьшает окно', () => {
    assert.equal(viewportOverlap(844, { height: 487, offsetTop: 50 }), 307);
    assert.equal(viewportOverlap(487, { height: 487, offsetTop: 0 }), 0);
    assert.equal(viewportOverlap(480, { height: 487, offsetTop: 0 }), 0);
  });

  test('при adjustResize панель видна без двойного отступа, при скрытии возвращается безопасный отступ', () => {
    const overlap = keyboardOverlap(450, 450);
    assert.equal(noteBarBottom({ overlap, visible: true }, 4, 42), 4);
    assert.equal(noteBarBottom({ overlap, visible: false }, 4, 42), 42);
  });
});
