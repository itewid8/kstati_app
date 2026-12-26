import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Topic } from '@/lib/types';
import { Icon, InputSheet, ModalSheet, radius, spacing, type as T, useTheme } from '@/ui';
import { Text } from '@/ui/ScaledText';

export type PickerProps = {
  folders: readonly Topic[];
  from: string | null;
  ids: readonly string[];
  hasSheets?: boolean;
  hasNotes?: boolean;
  copy: boolean;
  bottom: number;
  onChoose: (to: string | null) => void;
  onCreate: (title: string, to: string | null) => { id?: string; error?: string };
  onClose: () => void;
};

const ROOT_TITLE = 'Заметки';
const TITLE_MAX = 80;

export function FolderPicker(p: PickerProps) {
  const { c } = useTheme();
  const [at, setAt] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  const byId = useMemo(() => new Map(p.folders.map((f) => [f.id, f] as const)), [p.folders]);

  // Родителя нет среди доступных папок — считаем, что папка лежит в корне
  const parentOf = (f: Topic): string | null =>
    f.parentId && byId.has(f.parentId) ? f.parentId : null;

  // Путь от корня; seen защищает от цикла в данных
  const path: Topic[] = [];
  const seen = new Set<string>();
  let step = at === null ? undefined : byId.get(at);
  while (step && !seen.has(step.id)) {
    seen.add(step.id);
    path.unshift(step);
    const parent = parentOf(step);
    step = parent === null ? undefined : byId.get(parent);
  }

  const current = path[path.length - 1];
  const currentId = current?.id ?? null;
  const upId = path[path.length - 2]?.id ?? null;
  const children = p.folders.filter((f) => parentOf(f) === currentId);
  const blocked = path.some((f) => p.ids.includes(f.id));
  const canChoose = !blocked && (p.copy || currentId !== p.from);
  const groups = current?.groupIds.length ?? 0;
  const chooseLabel = `${p.copy ? 'Копировать' : 'Переместить'} в «${current?.title ?? ROOT_TITLE}»`;

  const go = (id: string | null) => {
    setError(null);
    setAt(id);
  };

  const create = (text: string) => {
    const title = text.trim();
    setDraft(text);
    setCreating(false);
    if (!title) {
      setError('Введите название папки');
      return;
    }
    const res = p.onCreate(title, currentId);
    if (res.error || !res.id) {
      setError(res.error ?? 'Не удалось создать папку');
      return;
    }
    setDraft('');
    go(res.id);
  };

  if (creating) {
    return (
      <InputSheet
        visible
        value={draft}
        title='Новая папка'
        submitLabel='Создать'
        maxLength={TITLE_MAX}
        bottomInset={p.bottom}
        onSubmit={create}
        onClose={() => setCreating(false)}
      />
    );
  }

  const crumb = (id: string | null, title: string) => {
    const last = id === currentId;
    return (
      <Pressable
        key={id ?? 'root'}
        onPress={() => go(id)}
        disabled={last}
        hitSlop={4}
        accessibilityRole='button'
        accessibilityState={{ disabled: last, selected: last }}
        style={({ pressed }) => [s.crumb, pressed && s.pressed]}
      >
        {id !== null && <Icon name='chevronRight' color={c.muted} size={14} />}
        <Text numberOfLines={1} style={[T.rowMeta, s.shrink, { color: last ? c.text : c.muted }]}>
          {title}
        </Text>
      </Pressable>
    );
  };

  return (
    <ModalSheet
      title={p.copy ? 'Копировать в папку' : 'Переместить в папку'}
      bottom={p.bottom}
      onClose={p.onClose}
    >
      <View style={s.path}>
        {crumb(null, ROOT_TITLE)}
        {path.map((f) => crumb(f.id, f.title))}
      </View>

      <Pressable
        onPress={() => go(upId)}
        disabled={currentId === null}
        accessibilityRole='button'
        accessibilityState={{ disabled: currentId === null }}
        style={({ pressed }) => [
          s.row,
          currentId === null && s.disabled,
          pressed && s.pressed,
        ]}
      >
        <Icon name='back' color={c.text} size={20} />
        <Text style={[T.rowTitle, s.title, { color: c.text }]}>На уровень выше</Text>
      </Pressable>

      {(groups > 0 || p.hasSheets) && (
        <View style={[s.notice, { backgroundColor: c.panel }]}>
          <Text style={[T.rowMeta, { color: c.text }]}>
            {p.hasSheets
              ? [
                  groups > 0 && p.hasNotes && 'Группа увидит обычные заметки.',
                  p.copy ? 'Копии заметок с отдельным доступом увидите только вы.' : 'У заметок с отдельным доступом права сохранятся.',
                ].filter(Boolean).join(' ')
              : `${groups > 1 ? 'Группы увидят' : 'Группа увидит'} заметки. Для подпапок доступ настраивается отдельно.`}
          </Text>
        </View>
      )}

      <Pressable
        onPress={() => p.onChoose(currentId)}
        accessibilityLabel={chooseLabel}
        disabled={!canChoose}
        accessibilityRole='button'
        accessibilityState={{ disabled: !canChoose }}
        style={({ pressed }) => [
          s.choose,
          { backgroundColor: c.text },
          !canChoose && s.disabled,
          pressed && s.pressed,
        ]}
      >
        <Text numberOfLines={1} ellipsizeMode='tail' style={[T.action, s.shrink, { color: c.bg }]}>
          {chooseLabel}
        </Text>
      </Pressable>

      <Text style={[T.section, s.section, { color: c.muted }]}>Папки</Text>

      <Pressable
        onPress={() => {
          setError(null);
          setCreating(true);
        }}
        disabled={blocked}
        accessibilityRole='button'
        accessibilityState={{ disabled: blocked }}
        style={({ pressed }) => [s.row, blocked && s.disabled, pressed && s.pressed]}
      >
        <Icon name='plus' color={c.text} size={20} />
        <Text style={[T.rowTitle, s.title, { color: c.text }]}>Новая папка</Text>
      </Pressable>

      {error !== null && (
        <Text accessibilityRole='alert' style={[T.rowMeta, s.hint, { color: c.text }]}>
          {error}
        </Text>
      )}

      {children.map((f) => {
        const off = blocked || p.ids.includes(f.id);
        const meta = off ? 'Недоступно' : f.groupIds.length > 0 ? 'Общая' : null;
        return (
          <Pressable
            key={f.id}
            onPress={() => go(f.id)}
            disabled={off}
            accessibilityRole='button'
            accessibilityLabel={meta ? `${f.title}, ${meta}` : f.title}
            accessibilityState={{ disabled: off }}
            style={({ pressed }) => [
              s.row,
              s.divided,
              { borderTopColor: c.hair },
              off && s.disabled,
              pressed && s.pressed,
            ]}
          >
            <Icon name='folder' color={c.muted} size={20} />
            <Text numberOfLines={1} style={[T.rowTitle, s.title, { color: c.text }]}>
              {f.title}
            </Text>
            {meta !== null && <Text style={[T.rowMeta, { color: c.muted }]}>{meta}</Text>}
            {!off && <Icon name='chevronRight' color={c.muted} size={16} />}
          </Pressable>
        );
      })}

      {children.length === 0 && (
        <Text style={[T.rowMeta, s.hint, { color: c.muted }]}>Вложенных папок нет</Text>
      )}
    </ModalSheet>
  );
}

const s = StyleSheet.create({
  path: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  crumb: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 36,
    maxWidth: '100%',
    paddingRight: 4,
    gap: 4,
  },
  shrink: { flexShrink: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingVertical: spacing[8],
    gap: spacing[12],
  },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  title: { flex: 1, minWidth: 0 },
  notice: { padding: spacing[12], marginBottom: spacing[8], borderRadius: radius.control },
  choose: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing[12],
    paddingVertical: spacing[8],
    borderRadius: radius.control,
  },
  section: { marginTop: spacing[12] },
  hint: { paddingVertical: spacing[8] },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.6 },
});
