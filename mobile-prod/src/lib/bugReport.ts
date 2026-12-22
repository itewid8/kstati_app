/**
 * Отчёт с кнопки-жучка: что сейчас открыто (снимок, экран, падение) — общее для кнопки, окна отчёта и ловушки ошибок.
 * На диск ничего не пишется. Снимок живёт, пока открыто окно; текст и тип — в памяти, до отправки или смены сессии.
 */
import { create } from 'zustand';
import type { FeedbackKind } from './api';
import type { CrashInfo } from './diag';

export type BugReportDraft = {
  /** Снимок экрана (файл); null — без снимка */
  shot: string | null;
  /** Экран, где нажали кнопку */
  route: string;
  /** Падение прошлого запуска или ошибка интерфейса — приложится к отчёту */
  crash?: CrashInfo | null;
};

/** Обычный отзыв или отчёт о падении — черновики у них раздельные */
export type BugMode = 'normal' | 'crash';
type BugText = { session: unknown; text: string; kind: FeedbackKind };

/** Недописанные отзывы: только в памяти, без снимка */
const texts = new Map<BugMode, BugText>();

export const saveBugText = (mode: BugMode, draft: BugText): void => {
  texts.set(mode, draft);
};

/** Черновик — только той же сессии */
export const readBugText = (mode: BugMode, session: unknown): BugText | null => {
  const draft = texts.get(mode);
  return draft && draft.session === session ? draft : null;
};

/** Отправлено: убрать черновик, если его не успели переписать */
export const clearBugText = (mode: BugMode, sent: string): void => {
  if (texts.get(mode)?.text === sent) texts.delete(mode);
};

/** Сессия сменилась — чужие черновики удалить */
export const dropForeignBugTexts = (session: unknown): void => {
  for (const mode of ['normal', 'crash'] as const) {
    const draft = texts.get(mode);
    if (draft && draft.session !== session) texts.delete(mode);
  }
};

type BugState = {
  /** Кнопка спрятана на время снимка */
  capturing: boolean;
  report: BugReportDraft | null;
  setCapturing: (on: boolean) => void;
  open: (report: BugReportDraft) => void;
  close: () => void;
};

export const useBug = create<BugState>((set) => ({
  capturing: false,
  report: null,
  setCapturing: (capturing) => set({ capturing }),
  open: (report) => set({ report, capturing: false }),
  close: () => set({ report: null }),
}));
