import AsyncStorage from '@react-native-async-storage/async-storage';
import { buildProgram, type ShownPick } from '@/content/program';
import { allPhilosophy, allVerses, setLibraryExtras } from '@/content/readings';
import {
  fetchVerseText,
  maybeEnrichLibrary,
  verifyProposals,
} from '@/services/enrichment.service';
import { useLibraryStore } from '@/stores/library.store';
import { useSettingsStore } from '@/stores/settings.store';
import { addDays, parseDayKey, toDayKey } from '@/utils/dates';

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

const json = (body: unknown, status = 200) => ({
  ok: status === 200,
  status,
  json: async () => body,
});
const CHAPTER = {
  verses: [
    { verse: 3, text: 'Confie-toi en l’Éternel, et pratique le bien ;' },
    { verse: 8, text: 'Laisse la colère, abandonne la fureur ;' },
  ],
};
const PROPOSALS = {
  verses: [
    { ref: 'Psaumes 37:3', themes: ['paix'], archetypes: ['mystique'] },
    { ref: 'Livre inventé 3:4', themes: ['paix'], archetypes: ['roi'] },
    { ref: 'Psaume 37:99', themes: ['paix'], archetypes: ['roi'] },
  ],
  quotes: [
    {
      author: 'Blaise Pascal',
      source: 'Pensées',
      text: 'Citation retrouvée sur Wikiquote.',
      reflection: 'Que t’apprend-elle ?',
      themes: ['sagesse'],
      archetypes: ['magicien'],
    },
    {
      author: 'Sénèque',
      text: 'Citation introuvable.',
      reflection: 'Et celle-ci ?',
      themes: ['paix'],
      archetypes: ['roi'],
    },
  ],
};

const fetchMock = jest.fn((url: string, init?: { body?: string }) => {
  if (url.includes('getbible')) return Promise.resolve(json(CHAPTER));
  if (url.includes('wikiquote')) {
    const found = decodeURIComponent(url).includes('retrouvée');
    return Promise.resolve(
      json({ query: { search: found ? [{ title: 'Blaise Pascal' }] : [] } }),
    );
  }
  expect(init?.body).not.toContain('<carnet>');
  return Promise.resolve(json({ ok: true, text: JSON.stringify(PROPOSALS) }));
});

beforeEach(async () => {
  (globalThis as unknown as { fetch: jest.Mock }).fetch = fetchMock;
  fetchMock.mockClear();
  await AsyncStorage.clear();
  setLibraryExtras([], []);
  useLibraryStore.setState({
    verses: [],
    philosophy: [],
    lastRunAt: null,
    lastTryAt: null,
    isHydrated: true,
  });
  await useSettingsStore.getState().hydrate();
  await useSettingsStore.getState().update({ libraryEnrichment: true });
});

describe('programme sans coach ni réseau', () => {
  it('reste complet chaque jour de l’année', () => {
    for (let i = 0; i < 366; i += 1) {
      const day = toDayKey(addDays(parseDayKey('2026-01-01'), i));
      const program = buildProgram(day, 'integral');
      expect(program.verse.text.length).toBeGreaterThan(0);
      expect(program.philosophy.text.length).toBeGreaterThan(0);
      expect(program.items).toHaveLength(6);
    }
  });
});

describe('sans répétition', () => {
  /** Rejoue des jours successifs comme l'app, en mémorisant ce qui est montré. */
  function simulate(days: number) {
    const shown: Record<string, ShownPick> = {};
    for (let i = 0; i < days; i += 1) {
      const day = toDayKey(addDays(parseDayKey('2026-01-01'), i));
      const program = buildProgram(day, 'integral', {}, null, shown);
      shown[day] = {
        verseId: program.verse.id,
        philoId: program.philosophy.id,
      };
    }
    return Object.values(shown);
  }

  it('ne remontre aucun verset avant d’avoir parcouru la bibliothèque', () => {
    const picks = simulate(allVerses().length);
    expect(new Set(picks.map(p => p.verseId)).size).toBe(picks.length);
  });

  it('ne remontre aucune lecture avant d’avoir parcouru la bibliothèque', () => {
    const picks = simulate(allPhilosophy().length);
    expect(new Set(picks.map(p => p.philoId)).size).toBe(picks.length);
  });

  it('garde le choix du jour, même si la bibliothèque grandit', () => {
    const shown = {
      '2026-03-01': { verseId: 'psaume-23-1', philoId: 'pascal-coeur' },
    };
    const program = buildProgram('2026-03-01', 'integral', {}, null, shown);
    expect(program.verse.id).toBe('psaume-23-1');
    expect(program.philosophy.id).toBe('pascal-coeur');
  });
});

describe('enrichissement vérifié', () => {
  it('ne garde que les textes retrouvés à la source', async () => {
    const { verses, philosophy } = await verifyProposals(
      JSON.stringify(PROPOSALS),
    );
    expect(verses.map(v => v.ref)).toEqual(['Psaume 37:3']);
    expect(verses[0].text).toBe(CHAPTER.verses[0].text);
    expect(philosophy.map(p => p.author)).toEqual(['Blaise Pascal']);
    expect(philosophy[0].source).toContain('Wikiquote');
  });

  it('refuse un passage trop long', async () => {
    expect(await fetchVerseText('Psaume 37:1-9')).toBeNull();
  });

  it('ajoute les entrées une fois par jour, sans le carnet', async () => {
    const now = new Date('2026-11-04T08:00:00Z');
    expect(await maybeEnrichLibrary(now)).toBe(2);
    expect(allVerses().some(v => v.id === 'psaume-37-3')).toBe(true);

    fetchMock.mockClear();
    expect(await maybeEnrichLibrary(now)).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('n’ajoute jamais deux fois la même entrée', async () => {
    await maybeEnrichLibrary(new Date('2026-11-04T08:00:00Z'));
    const count = allVerses().length + allPhilosophy().length;
    await maybeEnrichLibrary(new Date('2026-11-06T08:00:00Z'));
    expect(allVerses().length + allPhilosophy().length).toBe(count);
  });

  it('garde les ajouts après un redémarrage', async () => {
    await maybeEnrichLibrary(new Date('2026-11-04T08:00:00Z'));
    setLibraryExtras([], []);
    await useLibraryStore.getState().hydrate();
    expect(allVerses().some(v => v.id === 'psaume-37-3')).toBe(true);
  });

  it('ne fait rien quand le réglage est coupé', async () => {
    await useSettingsStore.getState().update({ libraryEnrichment: false });
    expect(await maybeEnrichLibrary()).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
