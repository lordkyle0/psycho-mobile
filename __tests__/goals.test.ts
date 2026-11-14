import { goalsSystemPrompt } from '@/content/coach';
import { hydrateDb } from '@/services/local-db.service';
import {
  parseGoalSuggestions,
  suggestGoals,
} from '@/services/goal-suggestions.service';
import { useSettingsStore } from '@/stores/settings.store';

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
const REPLY = JSON.stringify({
  goals: [
    {
      title: 'Marcher 20 minutes après le déjeuner',
      archetype: 'guerrier',
      why: 'Ton énergie est restée à 2/5 cette semaine.',
    },
    { title: 'Méditer 10 minutes', archetype: 'reine', why: 'Ton stress.' },
    { title: 'Lire un psaume', archetype: 'inconnu', why: '' },
    { title: 'Dormir avant 23 h', archetype: null, why: 'Sommeil court.' },
  ],
});

beforeEach(async () => {
  (globalThis as unknown as { fetch: jest.Mock }).fetch = fetchMock;
  fetchMock.mockReset();
  await hydrateDb();
  await useSettingsStore.getState().hydrate();
  await useSettingsStore.getState().update({ profile: 'masculin' });
});

describe('suggestions d’objectifs', () => {
  it('écarte les doublons, borne à trois et vérifie l’archétype', () => {
    const goals = parseGoalSuggestions(`Voici : ${REPLY}`, 'masculin', [
      'méditer 10 minutes',
    ]);
    expect(goals.map(g => g.title)).toEqual([
      'Marcher 20 minutes après le déjeuner',
      'Lire un psaume',
      'Dormir avant 23 h',
    ]);
    expect(goals[0].archetype).toBe('guerrier');
    expect(goals[1].archetype).toBeNull();
  });

  it('refuse une réponse illisible', () => {
    expect(parseGoalSuggestions('Repose-toi.', 'masculin', [])).toEqual([]);
  });

  it('envoie le carnet et les objectifs existants au coach, sans rien ajouter', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, text: REPLY }),
    });
    const result = await suggestGoals('week', 'semaine 46', ['Courir']);

    expect(result.ok).toBe(true);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.system).toContain('<carnet>');
    expect(body.system).toContain('- Courir');
    expect(body.system).toContain('dans la semaine');
  });

  it('signale une panne sans rien proposer', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    const result = await suggestGoals('day', 'aujourd’hui', []);
    expect(result.ok).toBe(false);
  });

  it('adapte la consigne à la journée', () => {
    expect(
      goalsSystemPrompt('', 'day', 'aujourd’hui', 'roi (Roi)', [], ''),
    ).toContain('dans la journée');
  });
});

describe('mesure des objectifs proposés', () => {
  const reply = (goals: object[]) => JSON.stringify({ goals });

  it('garde la mesure du coach, bornée à la période', () => {
    const [goal] = parseGoalSuggestions(
      reply([
        {
          title: 'Dormir 7 h au moins 4 nuits',
          archetype: null,
          why: 'Sommeil court.',
          measure: { metric: 'sleep_hours', threshold: 7, days: 4 },
        },
      ]),
      'masculin',
      [],
      'week',
    );
    expect(goal.measure).toEqual({
      metric: 'sleep_hours',
      threshold: 7,
      days: 4,
    });

    const [day] = parseGoalSuggestions(
      reply([
        {
          title: 'Rester calme',
          measure: { metric: 'stress', threshold: 9, days: 5 },
        },
      ]),
      'masculin',
      [],
      'day',
    );
    expect(day.measure).toEqual({ metric: 'stress', threshold: 5, days: 1 });
  });

  it("devine la mesure quand le coach l'oublie, et n'en invente pas", () => {
    const goals = parseGoalSuggestions(
      reply([
        { title: 'Dormir 7 heures pendant 4 jours', measure: null },
        {
          title: 'Lire un psaume',
          measure: { metric: 'inconnue', threshold: 1, days: 1 },
        },
      ]),
      'masculin',
      [],
      'week',
    );
    expect(goals[0].measure).toEqual({
      metric: 'sleep_hours',
      threshold: 7,
      days: 4,
    });
    expect(goals[1].measure).toBeNull();
  });
});
