// Только небольшие JPEG приложения. Ограничиваем также размеры после декодирования.
export function validNotePhoto(value: string): boolean {
  if (value.length > 60000 || !value.startsWith('/9j/') || value.length % 4) return false;
  const buf = Buffer.from(value, 'base64');
  if (buf.toString('base64') !== value || buf.length < 32 || buf.readUInt16BE(buf.length - 2) !== 0xffd9) return false;
  let frame = false;
  for (let i = 2; i + 4 <= buf.length;) {
    if (buf[i] !== 0xff) return false;
    const marker = buf[i + 1];
    const length = buf.readUInt16BE(i + 2);
    if (length < 2 || i + length + 2 >= buf.length - 2) return false;
    if (marker === 0xc0 || marker === 0xc2) {
      if (frame || length < 11) return false;
      const h = buf.readUInt16BE(i + 5), w = buf.readUInt16BE(i + 7);
      if (!w || !h || Math.max(w, h) > 800) return false;
      frame = true;
    } else if (marker === 0xda) return frame && length >= 8;
    else if (marker !== 0xc4 && marker !== 0xdb && marker !== 0xdd && marker !== 0xfe && (marker < 0xe0 || marker > 0xef)) return false;
    i += length + 2;
  }
  return false;
}
