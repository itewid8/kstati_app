import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo } from 'react';
import { planGridProps } from '@/adapters/calendar/plan';
import { useStore } from '@/lib/store';
import type { ID } from '@/lib/types';
import { PlanScreen } from '@/screens/calendar/PlanScreen';
import { nav, openTaskEditor, signedInOnly, useChrome, useClock, useInsets, usePersonColors } from '../common';
import { usePlanTransfer } from '../quick/usePlanTransfer';
import { holdTask } from '../quick/quickStore';
import { useCalendarSnapshot } from './useCalendar';

export type PlanContainerProps = { id: ID };

const goBack = () => (router.canGoBack() ? router.back() : router.dismissTo(nav.tab('tasks')));
const openStep = (id: ID) => openTaskEditor(id);
const toggleStep = (id: ID) => {
  useStore.getState().toggleTask(id);
};

/** C-Plan: сетка плана по дням; пока экран в фокусе, голос добавляет подзадачи в этот план (setVoiceParent) */
export const PlanContainer = signedInOnly(function Plan({ id }: PlanContainerProps) {
  const { onNavigate, onRec } = useChrome('tasks');
  const insets = useInsets();
  const snap = useCalendarSnapshot();
  const colors = usePersonColors(snap);
  const { today } = useClock();
  const data = useMemo(() => planGridProps(snap, { today }, colors, id), [snap, today, colors, id]);
  const missing = data === null;

  useFocusEffect(
    useCallback(() => {
      useStore.getState().setVoiceParent(id);
      return () => useStore.getState().setVoiceParent(null);
    }, [id]),
  );

  // План удалили (или его нет) — назад
  useEffect(() => {
    if (missing) goBack();
  }, [missing]);

  const startDate = data?.startDate;
  const { choose, transferSheet } = usePlanTransfer();
  const onAddStep = useCallback(() => choose('pickTask', id, () => {
    router.push(nav.taskEditor({ parentId: id, date: startDate }));
  }), [choose, id, startDate]);
  const onEdit = useCallback(() => router.push(nav.planEditor(id)), [id]);
  const onMore = useCallback(() => holdTask(id), [id]);

  if (!data) return null;
  const plan = (
    <PlanScreen
      {...data}
      insets={insets}
      onBack={goBack}
      onAddStep={onAddStep}
      onAdd={onAddStep}
      onEdit={onEdit}
      onMore={onMore}
      onToggleStep={toggleStep}
      onOpenStep={openStep}
      onLongPressStep={holdTask}
      onNavigate={onNavigate}
      onRec={onRec}
    />
  );
  return <>{plan}{transferSheet}</>;
});
