import { z } from 'zod';
import { env } from '@/config/env';
import { ARCHETYPES, type ArchetypeKey } from '@/content/archetypes';
import { ENRICH_REQUEST, enrichSystemPrompt } from '@/content/coach';
import {
  allPhilosophy,
  allVerses,
  type PhilosophyReading,
  type Theme,
  type Verse,
} from '@/content/readings';
import { useLibraryStore } from '@/stores/library.store';
import { useSettingsStore } from '@/stores/settings.store';
import { fetchWithTimeout } from '@/utils/fetch';
import { askCoachWith } from './coach.service';

const DAY_MS = 20 * 60 * 60 * 1000;
const RETRY_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 20_000;
const MAX_VERSES_PER_REF = 3;
const MAX_VERSE_LENGTH = 450;
const HEADERS = { 'User-Agent': 'PsychoMobile/1.0' };
/** Écartés volontairement : dans Segond 1910, Proverbes 27:17 parle de colère, pas d'amitié. */
const EXCLUDED_REFS = new Set(['Proverbes 27:17']);

export const THEMES: Theme[] = [
  'paix',
  'courage',
  'colere',
  'joie',
  'gratitude',
  'discipline',
  'sagesse',
  'relation',
  'repos',
  'espoir',
  'perseverance',
  'humilite',
  'amour',
];

/** Numéros des livres dans api.getbible.net (ordre protestant, 66 livres). */
export const BIBLE_BOOKS: Record<string, number> = Object.fromEntries(
  [
    'Genèse',
    'Exode',
    'Lévitique',
    'Nombres',
    'Deutéronome',
    'Josué',
    'Juges',
    'Ruth',
    '1 Samuel',
    '2 Samuel',
    '1 Rois',
    '2 Rois',
    '1 Chroniques',
    '2 Chroniques',
    'Esdras',
    'Néhémie',
    'Esther',
    'Job',
    'Psaume',
    'Proverbes',
    'Ecclésiaste',
    'Cantique des cantiques',
    'Ésaïe',
    'Jérémie',
    'Lamentations',
    'Ézéchiel',
    'Daniel',
    'Osée',
    'Joël',
    'Amos',
    'Abdias',
    'Jonas',
    'Michée',
    'Nahum',
    'Habacuc',
    'Sophonie',
    'Aggée',
    'Zacharie',
    'Malachie',
    'Matthieu',
    'Marc',
    'Luc',
    'Jean',
    'Actes',
    'Romains',
    '1 Corinthiens',
    '2 Corinthiens',
    'Galates',
    'Éphésiens',
    'Philippiens',
    'Colossiens',
    '1 Thessaloniciens',
    '2 Thessaloniciens',
    '1 Timothée',
    '2 Timothée',
    'Tite',
    'Philémon',
    'Hébreux',
    'Jacques',
    '1 Pierre',
    '2 Pierre',
    '1 Jean',
    '2 Jean',
    '3 Jean',
    'Jude',
    'Apocalypse',
  ].map((book, index) => [book, index + 1]),
);

const listSchema = z.array(z.string()).nullish();
const replySchema = z.object({
  verses: z
    .array(
      z.object({ ref: z.string(), themes: listSchema, archetypes: listSchema }),
    )
    .nullish(),
  quotes: z
    .array(
      z.object({
        author: z.string(),
        source: z.string().nullish(),
        text: z.string(),
        reflection: z.string(),
        themes: listSchema,
        archetypes: listSchema,
      }),
    )
    .nullish(),
});

export function slug(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function themesOf(list: string[] | null | undefined): Theme[] {
  return (list ?? []).filter((t): t is Theme => THEMES.includes(t as Theme));
}

function archetypesOf(list: string[] | null | undefined): ArchetypeKey[] {
  return (list ?? []).filter((a): a is ArchetypeKey => a in ARCHETYPES);
}

/** Texte exact du passage, ou null si la référence n'existe pas dans Segond 1910. */
export async function fetchVerseText(ref: string): Promise<string | null> {
  const m = ref
    .trim()
    .replace(/^Psaumes /, 'Psaume ')
    .match(/^(.+) (\d+):(\d+)(?:-(\d+))?$/);
  const book = m ? BIBLE_BOOKS[m[1]] : undefined;
  if (!m || !book) return null;
  const chapter = Number(m[2]);
  const from = Number(m[3]);
  const to = Number(m[4] ?? m[3]);
  if (to < from || to - from >= MAX_VERSES_PER_REF) return null;
  const res = await fetchWithTimeout(
    `https://api.getbible.net/v2/ls1910/${book}/${chapter}.json`,
    { headers: HEADERS },
    FETCH_TIMEOUT_MS,
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    verses?: { verse: number; text: string }[];
  };
  const parts: string[] = [];
  for (let n = from; n <= to; n += 1) {
    const verse = data.verses?.find(v => v.verse === n);
    if (!verse) return null;
    parts.push(verse.text.trim());
  }
  // Même nettoyage que la bibliothèque fixe : titre des psaumes retiré, majuscule initiale.
  const text = parts
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(
      /^(?:(?:Cantique des degrés|Cantique de David|De David)\.\s*)+/,
      '',
    )
    .replace(/ ,/g, ',')
    .trim();
  if (!text || text.length > MAX_VERSE_LENGTH) return null;
  return text[0].toUpperCase() + text.slice(1);
}

const normalize = (text: string) =>
  text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Vrai seulement si Wikiquote contient la phrase exacte sur une page de cet auteur. */
export async function isOnWikiquote(
  author: string,
  text: string,
): Promise<boolean> {
  const phrase = text
    .replace(/[«»"“”]/g, '')
    .replace(/[.!?…;:\s]+$/, '')
    .trim();
  const name = normalize(author)
    .split(/[\s.]+/)
    .filter(Boolean)
    .pop();
  if (!phrase || !name) return false;
  const url = `https://fr.wikiquote.org/w/api.php?action=query&list=search&format=json&srlimit=10&srsearch=${encodeURIComponent(
    `"${phrase}"`,
  )}`;
  const res = await fetchWithTimeout(
    url,
    { headers: HEADERS },
    FETCH_TIMEOUT_MS,
  );
  if (!res.ok) return false;
  const data = (await res.json()) as {
    query?: { search?: { title: string }[] };
  };
  return (data.query?.search ?? []).some(hit =>
    normalize(hit.title).includes(name),
  );
}

/** Propositions du coach, gardées seulement après vérification à la source. */
export async function verifyProposals(text: string): Promise<{
  verses: Verse[];
  philosophy: PhilosophyReading[];
}> {
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  let raw: unknown = null;
  try {
    raw = json ? JSON.parse(json) : null;
  } catch {
    raw = null;
  }
  const parsed = replySchema.safeParse(raw);
  if (!parsed.success) return { verses: [], philosophy: [] };

  const verses: Verse[] = [];
  for (const proposal of parsed.data.verses ?? []) {
    const themes = themesOf(proposal.themes);
    const archetypes = archetypesOf(proposal.archetypes);
    if (!themes.length || !archetypes.length) continue;
    const ref = proposal.ref.trim().replace(/^Psaumes /, 'Psaume ');
    if (EXCLUDED_REFS.has(ref)) continue;
    try {
      const verseText = await fetchVerseText(ref);
      if (verseText) {
        verses.push({
          id: slug(ref),
          ref,
          text: verseText,
          themes,
          archetypes,
        });
      }
    } catch {
      // Une référence injoignable est simplement ignorée.
    }
  }

  const philosophy: PhilosophyReading[] = [];
  for (const quote of parsed.data.quotes ?? []) {
    const themes = themesOf(quote.themes);
    const archetypes = archetypesOf(quote.archetypes);
    if (!themes.length || !archetypes.length || !quote.reflection.trim()) {
      continue;
    }
    try {
      if (!(await isOnWikiquote(quote.author, quote.text))) continue;
    } catch {
      continue;
    }
    philosophy.push({
      id: `${slug(quote.author)}-${slug(quote.text).slice(0, 40)}`,
      author: quote.author.trim(),
      source: `${quote.source?.trim() || 'Citation'} (vérifiée sur Wikiquote)`,
      text: quote.text.trim(),
      reflection: quote.reflection.trim(),
      themes,
      archetypes,
    });
  }
  return { verses, philosophy };
}

let running = false;

/** Au plus une fois par jour, avec le réseau : enrichit la bibliothèque sans envoyer le carnet. */
export async function maybeEnrichLibrary(now = new Date()): Promise<number> {
  const store = useLibraryStore.getState();
  if (!store.isHydrated) await store.hydrate();
  const { lastRunAt, lastTryAt } = useLibraryStore.getState();
  const since = (at: string | null) =>
    at ? now.getTime() - new Date(at).getTime() : Infinity;
  if (
    running ||
    !env.isCoachConfigured ||
    !useSettingsStore.getState().libraryEnrichment ||
    since(lastRunAt) < DAY_MS ||
    since(lastTryAt) < RETRY_MS
  ) {
    return 0;
  }
  running = true;
  try {
    await useLibraryStore.getState().markTry(now.toISOString());
    const system = enrichSystemPrompt(
      Object.keys(ARCHETYPES).join(', '),
      THEMES.join(', '),
      Object.keys(BIBLE_BOOKS).join(', '),
      allVerses()
        .map(v => v.ref)
        .join(' ; '),
      allPhilosophy()
        .map(p => `- ${p.author} : ${p.text.slice(0, 60)}`)
        .join('\n'),
    );
    const reply = await askCoachWith(system, [
      { role: 'user', content: ENRICH_REQUEST },
    ]);
    if (!reply.ok) return 0;
    const { verses, philosophy } = await verifyProposals(reply.text);
    return await useLibraryStore
      .getState()
      .add(verses, philosophy, now.toISOString());
  } finally {
    running = false;
  }
}
