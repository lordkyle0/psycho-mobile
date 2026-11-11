import AsyncStorage from '@react-native-async-storage/async-storage';
import { ARCHETYPES, type ArchetypeKey } from '@/content/archetypes';
import { ARCHETYPE_EXERCISES } from '@/content/exercises';
import { buildProgram, type CoachPlan } from '@/content/program';
import { PHILOSOPHY, VERSES } from '@/content/readings';
import { hydrateDb } from '@/services/local-db.service';
import {
  buildLibrary,
  parsePlan,
  planTomorrow,
  retryPendingPlan,
} from '@/services/plan.service';
import { usePlanStore } from '@/stores/plan.store';
import { useSettingsStore } from '@/stores/settings.store';
import { addDays, toDayKey } from '@/utils/dates';

const mockEnv = {
  coachEndpoint: '',
  coachModel: '',
  coachToken: '',
  syncUrl: 'https://script.google.com/macros/s/abc/exec',
  syncToken: 'jeton',
  isCoachLocal: false,
  isCoachScript: true,
  isCoachConfigured: true,
};
jest.mock('@/config/env', () => ({
  get env() {
    return mockEnv;
  },
}));

const fetchMock = jest.fn();
const scriptText = (text: string) => ({
  ok: true,
  status: 200,
  json: async () => ({ ok: true, text }),
});
const TOMORROW = () => toDayKey(addDays(new Date(), 1));
const CHOICE = {
  focus: 'guerrier',
  verse: 'esaie-41-10',
  philo: 'seneque-lettre-13',
  exercise: 'guerrier-tache',
  note: 'Ton stress était à 5/5 : demain, une seule tâche difficile, avant midi.',
};

beforeEach(async () => {
  (globalThis as unknown as { fetch: jest.Mock }).fetch = fetchMock;
  fetchMock.mockReset();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  await AsyncStorage.clear();
  await hydrateDb();
  await useSettingsStore.getState().hydrate();
  await useSettingsStore
    .getState()
    .update({ profile: 'integral', coachPlansTomorrow: true });
  usePlanStore.setState({ plans: {}, pending: null, isHydrated: true });
});

describe('bibliothèque', () => {
  it('a des identifiants uniques', () => {
    const ids = [...VERSES, ...PHILOSOPHY].map(item => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    const exercises = Object.values(ARCHETYPE_EXERCISES).flatMap(list =>
      list.map(e => e.id),
    );
    expect(new Set(exercises).size).toBe(exercises.length);
  });

  it.each(Object.keys(ARCHETYPES) as ArchetypeKey[])(
    'nourrit assez l’archétype %s',
    key => {
      expect(
        VERSES.filter(v => v.archetypes.includes(key)).length,
      ).toBeGreaterThanOrEqual(10);
      expect(
        PHILOSOPHY.filter(p => p.archetypes.includes(key)).length,
      ).toBeGreaterThanOrEqual(5);
    },
  );

  it('ne présente au coach que les archétypes du profil', () => {
    const library = buildLibrary('masculin');
    expect(library).toContain('- roi : Roi');
    expect(library).not.toContain('- reine : Reine');
    expect(library).toContain('esaie-41-10');
  });
});

describe('programme choisi par le coach', () => {
  const plan = (patch: Partial<CoachPlan> = {}): CoachPlan => ({
    date: '2026-11-04',
    focus: 'guerrier',
    verseId: 'esaie-41-10',
    philoId: 'seneque-lettre-13',
    exerciseId: 'guerrier-tache',
    note: 'Une seule tâche difficile demain.',
    ...patch,
  });

  it('remplace le calcul habituel pour ce jour-là', () => {
    const program = buildProgram('2026-11-04', 'integral', {}, plan());
    expect(program.focus.key).toBe('guerrier');
    expect(program.verse.id).toBe('esaie-41-10');
    expect(program.philosophy.id).toBe('seneque-lettre-13');
    expect(program.items.some(i => i.id === 'guerrier-tache')).toBe(true);
    expect(program.focusReason).toContain('Choisi par le coach');
  });

  it('est ignoré pour un autre jour', () => {
    const program = buildProgram('2026-11-05', 'integral', {}, plan());
    expect(program.focusReason).not.toContain('coach');
  });

  it.each([
    ['un verset inconnu', { verseId: 'invente-1-1' }],
    ['une lecture inconnue', { philoId: 'auteur-imaginaire' }],
    ['un archétype hors profil', { focus: 'reine' as const }],
  ])('est ignoré avec %s', (_, patch) => {
    const profile = 'focus' in patch ? 'masculin' : 'integral';
    const program = buildProgram('2026-11-04', profile, {}, plan(patch));
    expect(program.focusReason).not.toContain('coach');
  });
});

describe('réponse du coach', () => {
  it('lit le JSON même entouré de texte', () => {
    const parsed = parsePlan(
      `Voici : ${JSON.stringify(CHOICE)} Bonne nuit.`,
      '2026-11-04',
      'integral',
    );
    expect(parsed).toMatchObject({ focus: 'guerrier', verseId: 'esaie-41-10' });
  });

  it('refuse un verset absent de la bibliothèque', () => {
    expect(
      parsePlan(
        JSON.stringify({ ...CHOICE, verse: 'jean-99-1' }),
        '2026-11-04',
        'integral',
      ),
    ).toBeNull();
  });

  it('refuse une réponse sans JSON', () => {
    expect(parsePlan('Repose-toi bien.', '2026-11-04', 'integral')).toBeNull();
  });
});

describe('préparation du lendemain', () => {
  it('enregistre le programme de demain', async () => {
    fetchMock.mockResolvedValue(scriptText(JSON.stringify(CHOICE)));
    await planTomorrow();

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.action).toBe('coach');
    expect(body.system).toContain('<bibliotheque>');
    expect(usePlanStore.getState().plans[TOMORROW()]).toMatchObject({
      verseId: 'esaie-41-10',
    });
    expect(usePlanStore.getState().pending).toBeNull();
  });

  it('garde la demande en attente sans réseau, puis la reprend', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
    await planTomorrow();
    expect(usePlanStore.getState().pending).toBe(TOMORROW());

    fetchMock.mockResolvedValue(scriptText(JSON.stringify(CHOICE)));
    await retryPendingPlan();
    expect(usePlanStore.getState().pending).toBeNull();
    expect(usePlanStore.getState().plans[TOMORROW()]).toBeDefined();
  });

  it('abandonne une demande dont le jour est passé', async () => {
    usePlanStore.setState({ pending: '2020-01-01' });
    await retryPendingPlan();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(usePlanStore.getState().pending).toBeNull();
  });

  it('ne demande rien quand le réglage est coupé', async () => {
    await useSettingsStore.getState().update({ coachPlansTomorrow: false });
    await planTomorrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('survit au redémarrage', async () => {
    fetchMock.mockResolvedValue(scriptText(JSON.stringify(CHOICE)));
    await planTomorrow();
    usePlanStore.setState({ plans: {}, isHydrated: false });
    await usePlanStore.getState().hydrate();
    expect(usePlanStore.getState().plans[TOMORROW()]).toBeDefined();
  });
});
