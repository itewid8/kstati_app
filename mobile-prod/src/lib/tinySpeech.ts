// Generic module (native). Keep this API also in tinySpeech.web.ts.
// На iOS/Android TinyASR нет: предикат всегда false, работает прежнее распознавание.
export function useTinySpeech(_lang: string): boolean {
  return false;
}

export function warmTinySpeech(): void {}

export function startTinyPreview(_recorder: unknown, _lang: string): () => void {
  return () => undefined;
}

export function useTinyPreview(): string {
  return '';
}

export function useTinyProgress(): number | null {
  return null;
}

export async function transcribeTiny(_uri: string, _lang: string): Promise<string> {
  throw new Error('TinyASR доступен только в веб-версии');
}
