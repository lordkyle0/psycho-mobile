import React from 'react';
import { Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ReactTestRenderer from 'react-test-renderer';
import { GoalTracking } from '@/components/goals/GoalTracking';
import { createGoal, getGoal, saveCheckin } from '@/services/journal.service';
import { hydrateDb } from '@/services/local-db.service';
import { ThemeProvider } from '@/theme';
import { addDays, periodKey, toDayKey } from '@/utils/dates';

jest.setTimeout(20_000);

const today = new Date();
const WEEK = periodKey('week', today);

async function render(goalId: string) {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <ThemeProvider>
        <GoalTracking goalId={goalId} accent="#000" />
      </ThemeProvider>,
    );
  });
  return renderer!;
}

const texts = (r: ReactTestRenderer.ReactTestRenderer) =>
  r.root
    .findAllByType(Text)
    .map(t => t.props.children)
    .flat(Infinity)
    .join(' ');

const press = async (r: ReactTestRenderer.ReactTestRenderer, label: string) => {
  const button = r.root
    .findAll(node => typeof node.props.onPress === 'function')
    .find(node =>
      node
        .findAllByType(Text)
        .some(t => [t.props.children].flat(Infinity).join('') === label),
    );
  if (!button) throw new Error(`Bouton introuvable : ${label}`);
  await ReactTestRenderer.act(async () => {
    await button.props.onPress();
  });
};

describe('suivi dans la fiche d’objectif', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await hydrateDb();
  });

  it('montre le compte rempli par les bilans', async () => {
    await saveCheckin(toDayKey(today), { sleep_hours: 8 });
    const id = await createGoal('week', WEEK, 'Dormir', null, null, {
      metric: 'sleep_hours',
      threshold: 7,
      days: 4,
    });
    const r = await render(id);
    const text = texts(r);
    expect(text).toContain('Suivi automatique');
    expect(text).toContain('4 nuits de 7 h ou plus');
    expect(text).toContain('1/4');
  });

  it('propose d’activer le suivi deviné, puis le remplit', async () => {
    await saveCheckin(toDayKey(today), { sleep_hours: 8 });
    await saveCheckin(toDayKey(addDays(today, -7)), { sleep_hours: 8 });
    const id = await createGoal(
      'week',
      WEEK,
      'Dormir 7 heures pendant 4 jours',
    );
    const r = await render(id);
    expect(texts(r)).toContain('Cet objectif peut se suivre seul');

    await press(r, 'Activer le suivi automatique');
    expect(getGoal(id)).toMatchObject({
      metric: 'sleep_hours',
      threshold: 7,
      target_days: 4,
      progress: 25,
      status: 'doing',
    });
    expect(texts(r)).toContain('Suivi automatique');
  });

  it('se remplit à la main en un geste', async () => {
    const id = await createGoal('week', WEEK, 'Appeler un ami');
    const r = await render(id);
    expect(texts(r)).not.toContain('Cet objectif peut se suivre seul');
    await press(r, '50 %');
    expect(getGoal(id)).toMatchObject({ progress: 50, status: 'doing' });
    await press(r, '100 %');
    expect(getGoal(id)?.status).toBe('done');
  });
});
