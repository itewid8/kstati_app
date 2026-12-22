import { getDocumentAsync } from 'expo-document-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Image, Platform } from 'react-native';
import { removeFile } from '../../lib/fileBytes';

/** Путь из file:///…; null — другая схема, некорректный URI или переход через «..» */
function localPath(uri: string): string | null {
  if (!uri.startsWith('file:///')) return null;
  try {
    const path = decodeURIComponent(uri.slice('file://'.length));
    if (path.split('/').includes('..')) return null;
    // На iOS /private/var и /var — один и тот же каталог.
    return path.replace(/^\/private(?=\/var\/)/, '');
  } catch {
    return null;
  }
}

/** Удаляем только свои копии: blob: в браузере, файлы внутри кэша приложения на телефоне. */
async function removeTemporary(uris: string[]): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      for (const uri of uris) if (uri.startsWith('blob:')) removeFile(uri);
      return;
    }
    const { Paths } = await import('expo-file-system');
    const cache = localPath(Paths.cache.uri)?.replace(/\/+$/, '');
    if (!cache) return;
    for (const uri of uris) {
      const path = localPath(uri);
      if (path?.startsWith(`${cache}/`) && path.length > cache.length + 1) removeFile(uri);
    }
  } catch {
    /* сбой очистки не должен мешать добавлению фото */
  }
}

/** Копируем сжатое изображение в заметку. URI файла живёт лишь до конца импорта. */
export async function pickNotePhoto(): Promise<string | null> {
  const result = await getDocumentAsync({
    type: ['image/jpeg', 'image/png', 'image/webp', 'image/heic'],
    copyToCacheDirectory: true, base64: false, multiple: false,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset) return null;
  const { uri } = asset;
  // copyToCacheDirectory: true — на телефоне uri указывает на копию, а не на исходник.
  const temporary = [uri];
  try {
    if ((asset.size ?? 0) > 16 * 1024 * 1024) throw new Error('large file');
    // У react-native-web getSize пока поддерживает только колбэки.
    const { width, height } = await new Promise<{ width: number; height: number }>((resolve, reject) =>
      Image.getSize(uri, (w, h) => resolve({ width: w, height: h }), reject),
    );
    if (!width || !height || width * height > 50000000) throw new Error('image size');
    for (const limit of [720, 480, 320]) {
      const scale = Math.min(1, limit / Math.max(width, height));
      const context = ImageManipulator.manipulate(uri);
      try {
        context.resize({ width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) });
        const image = await context.renderAsync();
        try {
          const copy = await image.saveAsync({ format: SaveFormat.JPEG, compress: limit === 720 ? 0.74 : 0.58, base64: true });
          temporary.push(copy.uri);
          if (copy.base64?.startsWith('/9j/') && copy.base64.length <= 60000) return copy.base64;
        } finally { image.release(); }
      } finally { context.release(); }
    }
    throw new Error('compressed image size');
  } finally {
    await removeTemporary(temporary);
  }
}
