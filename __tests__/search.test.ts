import AsyncStorage from '@react-native-async-storage/async-storage';
import { helpCallLabel, helpLine, telUrl } from '@/content/coach';
import {
  createGoal,
  saveCheckin,
  saveReview,
  searchJournal,
  updateGoal,
} from '@/services/journal.service';
import { hydrateDb } from '@/services/local-db.service';
import { describeChart } from '@/utils/stats';

describe('recherche dans le carnet', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await hydrateDb();
    await saveCheckin('2026-11-08', {
      notes:
        'Longue journée, dispute au travail puis marche au bord du fleuve.',
      gratitude: 'Un repas en famille #famille',
    });
    await saveCheckin('2026-11-10', {
      lessons: 'La colère retombe en marchant.',
    });
    const goal = await createGoal('week', '2026-W46', 'Marcher 30 minutes');
    await updateGoal(goal, { notes: 'Après le dîner.' });
    await saveReview('week', '2026-W45', {
      note: 'Semaine agitée, peu de marche.',
    });
  });

  it('trouve dans les bilans, les objectifs et les notes de période, du plus récent au plus ancien', () => {
    const hits = searchJournal('march');
    expect(hits.map(h => h.kind)).toEqual([
      'goal',
      'checkin',
      'checkin',
      'review',
    ]);
    expect(hits[1]).toMatchObject({ date: '2026-11-10', label: 'Leçons' });
    expect(hits[2].excerpt).toContain('marche au bord du fleuve');
  });

  it('ignore les accents et la casse', () => {
    expect(searchJournal('COLERE')).toHaveLength(1);
    expect(searchJournal('diner')[0]).toMatchObject({ kind: 'goal' });
  });

  it('trouve une étiquette écrite dans une note', () => {
    expect(searchJournal('#famille')[0]).toMatchObject({
      date: '2026-11-08',
      label: 'Gratitude',
    });
  });

  it('ne cherche pas avec moins de deux caractères', () => {
    expect(searchJournal(' m ')).toEqual([]);
    expect(searchJournal('introuvable')).toEqual([]);
  });
});

describe('description des graphiques pour le lecteur d’écran', () => {
  it('lit les points d’une courbe', () => {
    expect(
      describeChart('Humeur', {
        type: 'line',
        points: [
          { label: 'L', value: 3 },
          { label: 'M', value: 4.5 },
        ],
      }),
    ).toBe('Humeur. L : 3, M : 4,5.');
  });

  it('lit un anneau et une répartition', () => {
    expect(
      describeChart('Régularité', {
        type: 'ring',
        value: 12,
        max: 30,
        label: 'jours avec bilan',
      }),
    ).toBe('Régularité. 12 sur 30 jours avec bilan.');
    expect(
      describeChart('Statuts', {
        type: 'split',
        segments: [
          { label: 'Atteint', value: 2, color: '#000' },
          { label: 'À faire', value: 1, color: '#000' },
        ],
      }),
    ).toBe('Statuts. Atteint : 2, À faire : 1.');
  });

  it('dit quand il n’y a pas de donnée', () => {
    expect(describeChart('Stress', { type: 'bars', points: [] })).toBe(
      'Stress. Aucune donnée.',
    );
  });
});

describe('contact d’aide', () => {
  it('prépare le numéro à appeler', () => {
    expect(telUrl(' 0800 32 123 ')).toBe('tel:080032123');
    expect(telUrl('+243 81 000 0000')).toBe('tel:+243810000000');
    expect(telUrl('')).toBeNull();
    expect(telUrl('abc')).toBeNull();
  });

  it('nomme le contact dans le bouton et dans le message', () => {
    expect(helpCallLabel('Maman', '0810000000')).toBe('📞 Appeler Maman');
    expect(helpCallLabel('', '3114')).toBe('📞 Appeler le 3114');
    expect(helpLine('Maman', '0810000000')).toBe(
      'Tu peux appeler Maman au 0810000000.',
    );
    expect(helpLine('Maman', '')).toBeNull();
  });
});
