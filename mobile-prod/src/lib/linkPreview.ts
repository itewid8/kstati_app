/** Заголовок, подпись и картинка сайта для карточки ссылки (POST /link/preview) */
import { useEffect, useState } from 'react';
import { request } from './net';
import { useStore } from './store';

export type LinkPreview = { title: string; description: string; image: string | null };

const known = new Map<string, LinkPreview | null>();
const pending = new Map<string, Promise<void>>();

function load(url: string, token: string): Promise<void> {
  const going = pending.get(url);
  if (going) return going;
  const job = request<{ preview?: Partial<LinkPreview> | null }>('/link/preview', { token, body: { url }, timeoutMs: 12_000 })
    .then(({ preview }) => {
      const title = typeof preview?.title === 'string' ? preview.title : '';
      known.set(url, title ? {
        title,
        description: typeof preview?.description === 'string' ? preview.description : '',
        image: typeof preview?.image === 'string' && preview.image.startsWith('https://') ? preview.image : null,
      } : null);
    })
    // Нет связи — остаётся домен, при следующем открытии попробуем снова
    .catch(() => {})
    .finally(() => { pending.delete(url); });
  pending.set(url, job);
  return job;
}

/**
 * Данные сайтов по адресам. fetch: false — только уже известные: черновик из редактора на чужие сайты не отправляем.
 * Поздний ответ для убранной ссылки просто остаётся в памяти и на экран не попадает.
 */
export function useLinkPreviews(urls: readonly string[], fetch: boolean): ReadonlyMap<string, LinkPreview | null> {
  const token = useStore((s) => s.session?.token);
  const [, redraw] = useState(0);
  const key = urls.join('\n');
  useEffect(() => {
    if (!fetch || !token || !key) return undefined;
    let on = true;
    for (const url of key.split('\n')) if (!known.has(url)) void load(url, token).then(() => { if (on) redraw((n) => n + 1); });
    return () => { on = false; };
  }, [key, fetch, token]);
  return known;
}
