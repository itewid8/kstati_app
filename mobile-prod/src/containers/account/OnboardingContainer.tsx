import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Text } from '@/ui/ScaledText';
import { router } from 'expo-router';
import { syncNow } from '@/lib/sync';
import { DEMO, useStore } from '@/lib/store';
import { BottomNav, fonts, useTheme } from '@/ui';
import { OfflineSky } from '@/screens/account/components/OfflineSky';
import { resetTo, signedInOnly, useChrome, useInsets } from '../common';
import { accountRoutes } from './routes';

const create = () => router.push(accountRoutes.createGroup('onboarding'));
const join = () => router.push(accountRoutes.joinGroup('onboarding'));

type S = ReturnType<typeof useStore.getState>;
const pendingEdits = (s: S) => s.outbox.length > 0 || s.quarantine.length > 0;
const noData = (s: S) =>
  !Object.keys(s.revs.groups).length && !Object.keys(s.revs.owners).length &&
  [s.tasks, s.groups, s.wishes, s.watch, s.ideas, s.topics, s.outbox].every((items) => items.length === 0);

export const offlineFirstLoad = (s: S) => !DEMO && s.net === 'offline' && noData(s);

function RetryIcon({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Path
        d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8M21 3v5h-5"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Заглушка на время повторной загрузки: плитки, строки и подпись */
function LoadingSkeleton() {
  const { c } = useTheme();
  return (
    <>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ width: '95%' }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={{ width: '19%', height: 51, borderRadius: 8, backgroundColor: c.hair }} />
          ))}
        </View>
        <View style={{ marginTop: 31, gap: 23 }}>
          {[1, 2, 3, 4, 5].map((n) => {
            const short = n % 2 === 1;
            return (
              <View key={n} style={{ gap: 9 }}>
                <View style={{ width: short ? '65.5%' : '84%', height: 13, borderRadius: 5, backgroundColor: c.hair }} />
                <View style={{ width: short ? '32.8%' : '42%', height: 10, borderRadius: 5, backgroundColor: c.alt }} />
              </View>
            );
          })}
        </View>
      </View>
      <Text
        accessible
        accessibilityLiveRegion="polite"
        style={{ marginTop: 32, fontFamily: fonts.sans400, fontSize: 14, lineHeight: 20, color: c.muted, textAlign: 'center' }}
      >
        Загружаем записи…
      </Text>
    </>
  );
}

/**
 * Ошибка первой загрузки без связи (повторить / выйти). Первый выбор группы теперь внутри «Домой»:
 * без ошибки — и как только записи или группы появились — уходим на /home
 */
export const OnboardingContainer = signedInOnly(function Onboarding() {
  const insets = useInsets();
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const session = useStore((s) => s.session);
  const offlineEmpty = useStore(offlineFirstLoad);
  const canLogout = useStore((s) => !pendingEdits(s));
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!offlineEmpty) resetTo('/home');
  }, [offlineEmpty]);

  if (offlineEmpty) {
    const retry = async () => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      try { await syncNow(); } finally {
        busyRef.current = false;
        if (useStore.getState().session === session) setBusy(false);
      }
    };
    const logout = () => {
      const s = useStore.getState();
      if (s.session !== session || pendingEdits(s)) return;
      s.logout();
      resetTo('/login');
    };
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: c.bg }}
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 17, paddingTop: insets.top + 14, paddingBottom: insets.bottom + 14 }}
      >
        <View style={{ minHeight: 48, justifyContent: 'center' }}>
          <Text
            accessibilityRole="header"
            style={{ fontFamily: fonts.sans600, fontSize: 27, lineHeight: 31, letterSpacing: -1, color: c.text }}
          >
            Домой
          </Text>
        </View>
        <View style={{ flexGrow: 1, paddingTop: 12, paddingBottom: canLogout ? 26 : 70, alignItems: 'center', justifyContent: 'center' }}>
          {busy ? (
            <LoadingSkeleton />
          ) : (
            <>
              <OfflineSky />
              <Text
                accessibilityRole="header"
                style={{
                  maxWidth: 295,
                  fontFamily: fonts.sans600,
                  fontSize: width <= 350 ? 19 : 20,
                  lineHeight: 25,
                  letterSpacing: -0.5,
                  color: c.text,
                  textAlign: 'center',
                }}
              >
                Не удалось загрузить записи
              </Text>
              <Text
                accessibilityRole="alert"
                accessibilityLiveRegion="assertive"
                style={{
                  marginTop: 10,
                  maxWidth: 285,
                  fontFamily: fonts.sans400,
                  fontSize: 14,
                  lineHeight: 20,
                  color: c.muted,
                  textAlign: 'center',
                }}
              >
                На этом устройстве ещё нет копии данных. Проверьте подключение и попробуйте снова.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={retry}
                style={({ pressed }) => ({
                  marginTop: 24,
                  width: '100%',
                  maxWidth: 217,
                  minHeight: 47,
                  borderRadius: 7,
                  backgroundColor: c.text,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <RetryIcon color={c.bg} />
                <Text style={{ fontFamily: fonts.sans600, fontSize: 15, color: c.bg }}>Повторить</Text>
              </Pressable>
            </>
          )}
        </View>
        {canLogout && (
          <Pressable
            accessibilityRole="button"
            onPress={logout}
            style={({ pressed }) => ({
              alignSelf: 'center',
              minHeight: 44,
              paddingHorizontal: 16,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text style={{ fontFamily: fonts.sans400, fontSize: 14, color: c.accent }}>Выйти</Text>
          </Pressable>
        )}
      </ScrollView>
    );
  }
  return null;
});

type GateTab = 'tasks' | 'watch';

const GATE_TEXT: Record<GateTab, { title: string; text: string }> = {
  tasks: {
    title: 'Дела',
    text: 'Дела живут в группе. Создайте свою или вступите по коду от близких — тогда дела можно будет добавлять через «+» и голосом.',
  },
  watch: {
    title: 'Смотреть',
    text: 'Фильмы и сериалы — общий список группы. Создайте свою или вступите по коду от близких, чтобы собирать, что посмотреть вместе.',
  },
};

/** «+» без группы: добавлять некуда — сначала группа */
const openGroupMenu = () =>
  useStore.getState().setMenu({
    title: 'Сначала нужна группа',
    actions: [
      { label: 'Создать группу', onPress: create },
      { label: 'Войти по коду', onPress: join },
    ],
  });

const gateBtn = { flex: 1, height: 46, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 } as const;

const GroupGateView = signedInOnly(function GroupGateView({ tab }: { tab: GateTab }) {
  const insets = useInsets();
  const { c } = useTheme();
  const { onNavigate, onRec } = useChrome(tab);
  const t = GATE_TEXT[tab];
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ paddingTop: insets.top + 17, paddingHorizontal: 17, gap: 10 }}>
        <Text accessibilityRole="header" style={{ fontFamily: fonts.sans600, fontSize: 30, color: c.text }}>
          {t.title}
        </Text>
        <Text style={{ fontFamily: fonts.sans400, fontSize: 14, lineHeight: 19, color: c.muted }}>{t.text}</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <Pressable
            accessibilityRole="button"
            onPress={create}
            style={({ pressed }) => [gateBtn, { backgroundColor: c.accent, opacity: pressed ? 0.7 : 1 }]}
          >
            <Text numberOfLines={1} style={{ fontFamily: fonts.sans600, fontSize: 15, color: c.bg }}>
              Создать группу
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={join}
            style={({ pressed }) => [gateBtn, { backgroundColor: c.accentSoft, opacity: pressed ? 0.7 : 1 }]}
          >
            <Text numberOfLines={1} style={{ fontFamily: fonts.sans600, fontSize: 15, color: c.accent }}>
              Войти по коду
            </Text>
          </Pressable>
        </View>
      </View>
      <BottomNav
        active={tab}
        onSelect={onNavigate}
        onRec={onRec}
        onAdd={openGroupMenu}
        style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom }}
      />
    </View>
  );
});

/** «Дела» / «Смотреть» без группы: объяснение, создать / вступить и рабочая нижняя панель */
export function GroupGate({ tab }: { tab: GateTab }) {
  return <GroupGateView tab={tab} />;
}
