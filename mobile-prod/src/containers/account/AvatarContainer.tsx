import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { useNavigation } from 'expo-router';
import { useShallow } from 'zustand/react/shallow';
import { autoColor, isSymbolValid, lookOf, lookPatch, type LookDraft } from '@/adapters/account/avatar';
import { useStore, type NickStatus } from '@/lib/store';
import type { Gender, PersonColor } from '@/lib/types';
import { AvatarScreen } from '@/screens/account/AvatarScreen';
import type { NickState } from '@/screens/account/EditFieldScreen';
import { NO_ME, signedInOnly, useInsets, type StoreState } from '../common';
import { backToProfile } from './back';

const pickLook = (s: StoreState) => ({ me: s.me ?? NO_ME, users: s.users, groups: s.groups });

const NICK_RULE = 'От 3 до 20 символов: буквы, цифры, «_» и «.»';
/** Пробелы и «@» в начале не вводятся */
const cleanNick = (t: string) => t.replace(/\s/g, '').replace(/^@/, '');

/** Только тронутые поля; остальные берутся из профиля */
type FieldsDraft = { name?: string; nick?: string; gender?: Gender | null };

type AvatarProps = {
  color?: PersonColor;
  /** «Личные данные»: вместе с иконкой правятся имя, никнейм и пол */
  personal?: boolean;
};

/**
 * «Иконка»: цвет и символ — черновик до СОХРАНИТЬ. color — цвет, нажатый в профиле: он сразу выбран.
 * Нет связи — правка уходит в очередь (setLook); отказ сервера — страница остаётся с текстом ошибки
 */
function Avatar({ color, personal = false }: AvatarProps) {
  const s = useStore(useShallow(pickLook));
  const insets = useInsets();
  const [draft, setDraft] = useState<LookDraft>(() => ({ ...lookOf(s.me), ...(color && { color }) }));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const auto = useMemo(() => autoColor(s), [s]);
  const patch = useMemo(() => lookPatch(draft, s.me), [draft, s.me]);
  const saving = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const [fields, setFields] = useState<FieldsDraft>({});
  const name = fields.name ?? s.me.name;
  const nick = fields.nick ?? s.me.nick ?? '';
  const gender = fields.gender !== undefined ? fields.gender : (s.me.gender ?? null);
  const nameChanged = fields.name !== undefined && name.trim() !== s.me.name;
  const nickChanged = nick.toLowerCase() !== (s.me.nick ?? '').toLowerCase();
  const profileChanged = nameChanged || nickChanged || gender !== (s.me.gender ?? null);

  /** Ответ хранится вместе с ником, к которому относится: чужой ответ не разрешит сохранение */
  const [checked, setChecked] = useState<{ nick: string; status: NickStatus } | null>(null);
  useEffect(() => {
    if (!nickChanged || !nick) return;
    let stale = false;
    const t = setTimeout(async () => {
      const status = await useStore.getState().checkNick(nick);
      if (!stale) setChecked({ nick, status });
    }, 400);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [nick, nickChanged]);
  const nickState: NickState = !nickChanged ? 'same' : !nick ? 'empty' : checked?.nick === nick ? checked.status : 'checking';
  const nickOk = nickState === 'same' || nickState === 'free' || nickState === 'empty';

  /** Прежний символ не проверяется: старое длинное значение не мешает другим правкам */
  const symbolOk = patch.avatar == null || isSymbolValid(patch.avatar);
  const changed = profileChanged || Object.keys(patch).length > 0;
  const canSave = changed && (!nameChanged || name.trim().length > 0) && nickOk && symbolOk;

  const navigation = useNavigation();
  const dirty = personal && changed;
  /** Отложенный уход: пока задан, открыта панель подтверждения */
  const [exit, setExit] = useState<(() => void) | null>(null);
  /** Уход уже решён: второй раз не уходим и beforeRemove не перехватываем */
  const left = useRef(false);
  const leave = useCallback((go: () => void) => {
    if (left.current) return;
    left.current = true;
    setExit(null);
    go();
  }, []);
  const requestLeave = useCallback(
    (go: () => void) => {
      if (!dirty) return leave(go);
      // Идёт запись: при успехе экран закроется сам, при отказе останется
      if (saving.current) return;
      Keyboard.dismiss();
      setExit(() => go);
    },
    [dirty, leave],
  );
  useEffect(
    () =>
      navigation.addListener('beforeRemove', (e) => {
        if (!dirty || left.current || !useStore.getState().me) return;
        e.preventDefault();
        requestLeave(() => navigation.dispatch(e.data.action));
      }),
    [navigation, dirty, requestLeave],
  );
  // Экран мог остаться в стеке: после возврата уход снова доступен
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        left.current = false;
      }),
    [navigation],
  );
  useEffect(() => {
    if (personal) navigation.setOptions({ gestureEnabled: !dirty });
  }, [navigation, personal, dirty]);
  const onBack = useCallback(() => requestLeave(backToProfile), [requestLeave]);
  const onCancel = useCallback(() => leave(backToProfile), [leave]);

  const editFields = useCallback((next: FieldsDraft) => {
    setFields((f) => ({ ...f, ...next }));
    setError(null);
  }, []);
  const onChangeName = useCallback((t: string) => editFields({ name: t }), [editFields]);
  const onChangeNick = useCallback((t: string) => editFields({ nick: cleanNick(t) }), [editFields]);
  const onChangeGender = useCallback((g: Gender | null) => editFields({ gender: g }), [editFields]);

  const onPickColor = useCallback((c: PersonColor | null) => {
    setDraft((d) => ({ ...d, color: c }));
    setError(null);
  }, []);
  const onChangeSymbol = useCallback((symbol: string) => {
    setDraft((d) => ({ ...d, symbol }));
    setError(null);
  }, []);
  const uid = s.me.id;
  const save = useCallback(async (go: () => void) => {
    if (!canSave || saving.current) return;
    /** Профиль той же сессии; null — пользователь вышел или сменился */
    const sameMe = () => {
      const me = useStore.getState().me;
      return me && me.id === uid ? me : null;
    };
    if (!sameMe()) return;
    saving.current = true;
    setExit(null);
    setBusy(true);
    setError(null);
    try {
      if (profileChanged) {
        const err = await useStore.getState().saveProfile({ name: name.trim(), nick, gender });
        if (!sameMe()) return;
        if (err) return setError(err);
        // Поля сохранены: при отказе setLook повтор отправит только вид
        setFields({});
      }
      const me = sameMe();
      if (!me) return;
      const look = lookPatch(draft, me);
      if (Object.keys(look).length > 0) {
        const err = await useStore.getState().setLook(look);
        if (!sameMe()) return;
        if (err) return setError(err);
      }
      if (alive.current) leave(go);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }, [canSave, uid, profileChanged, name, nick, gender, draft, leave]);
  const onSave = useCallback(() => save(backToProfile), [save]);

  return (
    <AvatarScreen
      name={name}
      personal={
        personal
          ? {
              nick,
              gender,
              nickState,
              nickError: nickState === 'invalid' ? NICK_RULE : null,
              onChangeName,
              onChangeNick,
              onChangeGender,
            }
          : undefined
      }
      color={draft.color}
      autoColor={auto}
      symbol={draft.symbol}
      symbolInvalid={!symbolOk}
      leave={exit ? { onSave: () => save(exit), onDiscard: () => leave(exit), onStay: () => setExit(null) } : undefined}
      canSave={canSave}
      busy={busy}
      error={error}
      insets={insets}
      onBack={onBack}
      onPickColor={onPickColor}
      onChangeSymbol={onChangeSymbol}
      onCancel={onCancel}
      onSave={onSave}
    />
  );
}

/** Сменился пользователь — черновик начинается заново */
export const AvatarContainer = signedInOnly(function AvatarSession(props: AvatarProps) {
  const id = useStore((s) => s.me?.id);
  return <Avatar key={id} {...props} />;
});
