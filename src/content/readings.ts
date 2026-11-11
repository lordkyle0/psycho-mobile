import type { ArchetypeKey } from './archetypes';

/** Thèmes de la bibliothèque : le coach et le programme s'en servent selon l'état du carnet. */
export type Theme =
  | 'paix'
  | 'courage'
  | 'colere'
  | 'joie'
  | 'gratitude'
  | 'discipline'
  | 'sagesse'
  | 'relation'
  | 'repos'
  | 'espoir'
  | 'perseverance'
  | 'humilite'
  | 'amour';

// Versets : traduction Louis Segond 1910 (domaine public).
export interface Verse {
  id: string;
  ref: string;
  text: string;
  themes: Theme[];
  archetypes: ArchetypeKey[];
}

import { VERSES } from './verses';
export { VERSES };

// Plan de lecture : Proverbes selon le jour du mois, un Psaume, et les quatre Évangiles en continu.
const GOSPELS: [string, number][] = [
  ['Matthieu', 28],
  ['Marc', 16],
  ['Luc', 24],
  ['Jean', 21],
];
const GOSPEL_CHAPTERS = GOSPELS.reduce((n, [, c]) => n + c, 0);

export interface BiblePlan {
  proverbs: string;
  psalm: string;
  gospel: string;
}

export function biblePlan(dayOfMonth: number, dayOfYear: number): BiblePlan {
  let idx = (dayOfYear - 1) % GOSPEL_CHAPTERS;
  let gospel = '';
  for (const [book, chapters] of GOSPELS) {
    if (idx < chapters) {
      gospel = `${book} ${idx + 1}`;
      break;
    }
    idx -= chapters;
  }
  return {
    proverbs: `Proverbes ${Math.min(dayOfMonth, 31)}`,
    psalm: `Psaume ${((dayOfYear - 1) % 150) + 1}`,
    gospel,
  };
}

export interface PhilosophyReading {
  id: string;
  author: string;
  source: string;
  text: string;
  reflection: string;
  themes: Theme[];
  archetypes: ArchetypeKey[];
}

import { PHILOSOPHY } from './philosophy';
export { PHILOSOPHY };

// Entrées ajoutées en arrière-plan, après vérification : la bibliothèque fixe reste le socle hors connexion.
let extraVerses: Verse[] = [];
let extraPhilosophy: PhilosophyReading[] = [];

export function setLibraryExtras(
  verses: Verse[],
  philosophy: PhilosophyReading[],
): void {
  extraVerses = verses;
  extraPhilosophy = philosophy;
}

export function allVerses(): Verse[] {
  return extraVerses.length ? [...VERSES, ...extraVerses] : VERSES;
}

export function allPhilosophy(): PhilosophyReading[] {
  return extraPhilosophy.length
    ? [...PHILOSOPHY, ...extraPhilosophy]
    : PHILOSOPHY;
}
