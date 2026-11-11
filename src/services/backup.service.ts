import { z } from 'zod';
import type { CoachPlan, ShownPick } from '@/content/program';
import type { PhilosophyReading, Verse } from '@/content/readings';
import {
  dumpRows,
  importRows,
  SYNC_TABLE_NAMES,
} from '@/services/local-db.service';
import BackupFile from '@/specs/NativeBackupFile';
import { useCoachMemoryStore } from '@/stores/coach-memory.store';
import { useCoachStore, type CoachMessage } from '@/stores/coach.store';
import { useLibraryStore } from '@/stores/library.store';
import { usePlanStore } from '@/stores/plan.store';
import { useSettingsStore } from '@/stores/settings.store';
import { nowIso, toDayKey } from '@/utils/dates';

const APP_ID = 'psycho-mobile';
const FORMAT = 1;

const reminder = z.object({
  enabled: z.boolean(),
  hour: z.number().int().min(0).max(23),
  minute: z.number().int().min(0).max(59),
});

const backupSchema = z.object({
  app: z.literal(APP_ID),
  format: z.literal(FORMAT),
  exported_at: z.string(),
  settings: z
    .object({
      name: z.string(),
      profile: z.enum(['masculin', 'feminin', 'integral']).nullable(),
      morning: reminder,
      evening: reminder,
    })
    .optional(),
  tables: z
    .record(z.string(), z.array(z.record(z.string(), z.unknown())))
    .default({}),
  coach: z
    .array(
      z.looseObject({
        id: z.string(),
        role: z.enum(['user', 'assistant']),
        content: z.string(),
        at: z.string(),
      }),
    )
    .default([]),
  coachMemory: z.array(z.string()).default([]),
  plans: z
    .object({
      plans: z.record(z.string(), z.unknown()).default({}),
      shown: z.record(z.string(), z.unknown()).default({}),
    })
    .default({ plans: {}, shown: {} }),
  library: z
    .object({
      verses: z.array(z.unknown()).default([]),
      philosophy: z.array(z.unknown()).default([]),
    })
    .default({ verses: [], philosophy: [] }),
});

export type Backup = z.infer<typeof backupSchema>;
export type BackupSettings = NonNullable<Backup['settings']>;

/** Le sélecteur de fichiers est présent dans cet APK. */
export const isBackupAvailable = BackupFile != null;

/** Tout ce que le téléphone contient : carnet, objectifs, conversation, programmes, bibliothèque ajoutée. */
export function buildBackup(): Backup {
  const settings = useSettingsStore.getState();
  const plans = usePlanStore.getState();
  const library = useLibraryStore.getState();
  return {
    app: APP_ID,
    format: FORMAT,
    exported_at: nowIso(),
    settings: {
      name: settings.name,
      profile: settings.profile,
      morning: settings.morning,
      evening: settings.evening,
    },
    tables: Object.fromEntries(SYNC_TABLE_NAMES.map(t => [t, dumpRows(t)])),
    coach: useCoachStore.getState().messages,
    coachMemory: useCoachMemoryStore.getState().notes,
    plans: { plans: plans.plans, shown: plans.shown },
    library: { verses: library.verses, philosophy: library.philosophy },
  };
}

export type RestoreResult =
  | { ok: true; rows: number; messages: number; settings?: BackupSettings }
  | { ok: false; message: string };

/**
 * Fusionne une sauvegarde avec ce que le téléphone contient déjà : pour chaque ligne, la version la plus
 * récente gagne, et rien de ce qui existe n'est effacé.
 */
export async function restoreBackup(json: string): Promise<RestoreResult> {
  let parsed: Backup;
  try {
    parsed = backupSchema.parse(JSON.parse(json));
  } catch {
    return {
      ok: false,
      message: "Ce fichier n'est pas une sauvegarde de l'application.",
    };
  }

  let applied = 0;
  for (const table of SYNC_TABLE_NAMES) {
    applied += await importRows(table, parsed.tables[table] ?? []);
  }
  const messages = await useCoachStore
    .getState()
    .merge(parsed.coach as CoachMessage[]);
  // La mémoire du téléphone, plus récente, n'est jamais remplacée par celle du fichier.
  const memory = useCoachMemoryStore.getState();
  if (memory.notes.length === 0 && parsed.coachMemory.length > 0) {
    await memory.save(parsed.coachMemory, parsed.exported_at);
  }
  await usePlanStore
    .getState()
    .merge(
      parsed.plans.plans as Record<string, CoachPlan>,
      parsed.plans.shown as Record<string, ShownPick>,
    );
  const library = useLibraryStore.getState();
  await library.add(
    parsed.library.verses as Verse[],
    parsed.library.philosophy as PhilosophyReading[],
    library.lastRunAt ?? parsed.exported_at,
  );
  return { ok: true, rows: applied, messages, settings: parsed.settings };
}

export type FileStatus = 'done' | 'cancelled' | 'failed';

/** Propose d'enregistrer la sauvegarde là où la personne le choisit. */
export async function saveBackupFile(): Promise<FileStatus> {
  if (!BackupFile) return 'failed';
  try {
    const saved = await BackupFile.save(
      `carnet-${toDayKey()}.json`,
      JSON.stringify(buildBackup()),
    );
    return saved ? 'done' : 'cancelled';
  } catch (e) {
    if (__DEV__) console.warn('Sauvegarde impossible', e);
    return 'failed';
  }
}

/** Fait choisir un fichier de sauvegarde et le fusionne. Renvoie null si la personne annule. */
export async function restoreBackupFile(): Promise<RestoreResult | null> {
  if (!BackupFile) {
    return {
      ok: false,
      message: 'Restauration indisponible sur ce téléphone.',
    };
  }
  try {
    const json = await BackupFile.open();
    return json == null ? null : await restoreBackup(json);
  } catch (e) {
    if (__DEV__) console.warn('Restauration impossible', e);
    return { ok: false, message: 'Ce fichier ne peut pas être lu.' };
  }
}
