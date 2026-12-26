import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { router } from 'expo-router';
import { syncNow } from '@/lib/sync';
import { DEMO, useStore } from '@/lib/store';
import { BottomNav, PushButton, fonts, size as S, space, type as T, useTheme } from '@/ui';
import { GroupInvitation } from '@/screens/account/GroupInvitation';
import { resetTo, signedInOnly, useChrome, useInsets } from '../common';
import { accountRoutes } from './routes';
import { spacing, controlSize } from '@/ui/tokens';

const create = () => router.push(accountRoutes.createGroup('onboarding'));
const join = () => router.push(accountRoutes.joinGroup('onboarding'));

type State = ReturnType<typeof useStore.getState>;
const pendingEdits = (s: State) => s.outbox.length > 0 || s.quarantine.length > 0;
const noData = (s: State) =>
  !Object.keys(s.revs.groups).length && !Object.keys(s.revs.owners).length &&
  [s.tasks, s.groups, s.wishes, s.watch, s.ideas, s.topics, s.outbox].every((items) => items.length === 0);

export const offlineFirstLoad = (s: State) => !DEMO && s.net === 'offline' && noData(s);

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
            <View key={i} style={{ width: '19%', height: 51, backgroundColor: c.hair }} />
          ))}
        </View>
        <View style={{ marginTop: 31, gap: 23 }}>
          {[1, 2, 3, 4, 5].map((n) => {
            const short = n % 2 === 1;
            return (
              <View key={n} style={{ gap: spacing[9] }}>
                <View style={{ width: short ? '65.5%' : '84%', height: 13, backgroundColor: c.hair }} />
                <View style={{ width: short ? '32.8%' : '42%', height: 10, backgroundColor: c.alt }} />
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
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: space.side, paddingTop: insets.top + 14, paddingBottom: insets.bottom + 14 }}
      >
        <View style={{ minHeight: controlSize[48], justifyContent: 'center' }}>
          <Text
            accessibilityRole="header"
            style={{ ...T.innerTitle, color: c.text }}
          >
            Домой
          </Text>
        </View>
        <View style={{ flexGrow: 1, paddingTop: spacing[12], paddingBottom: canLogout ? spacing[26] : 70, alignItems: 'center', justifyContent: 'center' }}>
          {busy ? (
            <LoadingSkeleton />
          ) : (
            <>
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
                  marginTop: spacing[10],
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
              <PushButton kind="primary" icon="refresh" label="Повторить" onPress={() => void retry()} style={{ marginTop: spacing[24], width: '100%', maxWidth: 240 }} />
            </>
          )}
        </View>
        {canLogout && (
          <Pressable
            accessibilityRole="button"
            onPress={logout}
            style={({ pressed }) => ({
              alignSelf: 'center',
              minHeight: controlSize[44],
              paddingHorizontal: spacing[16],
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text style={[T.action, { color: c.text }]}>Выйти</Text>
          </Pressable>
        )}
      </ScrollView>
    );
  }
  return null;
});

type GateTab = 'tasks' | 'watch';

const GATE_TITLE: Record<GateTab, string> = { tasks: 'Дела', watch: 'Смотреть' };

/** «+» без группы: добавлять некуда — сначала группа */
const openGroupMenu = () =>
  useStore.getState().setMenu({
    title: 'Сначала нужна группа',
    actions: [
      { label: 'Создать группу', onPress: create },
      { label: 'Войти по коду', onPress: join },
    ],
  });

const GroupGateView = signedInOnly(function GroupGateView({ tab }: { tab: GateTab }) {
  const insets = useInsets();
  const { c } = useTheme();
  const { onNavigate, onRec } = useChrome(tab);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingTop: insets.top + 17,
          paddingHorizontal: space.side,
          paddingBottom: 86 + insets.bottom,
        }}
      >
        <Text accessibilityRole="header" style={{ ...T.innerTitle, color: c.text }}>
          {GATE_TITLE[tab]}
        </Text>
        <View style={{ marginTop: spacing[12] }}>
          <GroupInvitation onCreate={create} onJoin={join} />
        </View>
      </ScrollView>
      <BottomNav
        active={tab}
        onSelect={onNavigate}
        onRec={onRec}
        onAdd={openGroupMenu}
        style={{ position: 'absolute', left: space.side, right: space.side, bottom: insets.bottom + S.navBottom }}
      />
    </View>
  );
});

/** «Дела» / «Смотреть» без группы: создать / вступить и рабочая нижняя панель */
export function GroupGate({ tab }: { tab: GateTab }) {
  return <GroupGateView tab={tab} />;
}
