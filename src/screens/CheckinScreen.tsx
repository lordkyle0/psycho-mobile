import React, { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { CheckinForm } from '@/components/checkin/CheckinForm';
import { DayNav } from '@/components/checkin/DayNav';
import { Screen } from '@/components/layout/Screen';
import { toDayKey } from '@/utils/dates';

export function CheckinScreen() {
  const today = toDayKey();
  const [selected, setSelected] = useState<string | null>(null);
  const date = selected ?? today;

  // Rouvre toujours sur aujourd'hui, pour ne pas remplir un jour passé par erreur.
  useFocusEffect(useCallback(() => () => setSelected(null), []));

  return (
    <Screen title="Bilan du jour">
      <DayNav date={date} onChange={d => setSelected(d === today ? null : d)} />
      <CheckinForm date={date} />
    </Screen>
  );
}
