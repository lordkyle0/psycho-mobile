import { z } from 'zod';
import { env } from '@/config/env';
import { MEMORY_REQUEST, memorySystemPrompt } from '@/content/coach';
import {
  MAX_MEMORY_NOTES,
  useCoachMemoryStore,
} from '@/stores/coach-memory.store';
import { useCoachStore, type CoachMessage } from '@/stores/coach.store';
import { useSettingsStore } from '@/stores/settings.store';
import { askCoachWith } from './coach.service';

/** Nombre de nouveaux messages avant de mettre la mémoire à jour. */
export const MEMORY_EVERY = 8;
const MAX_INPUT_MESSAGES = 16;
const MAX_MESSAGE_LENGTH = 400;
const MAX_NOTE_LENGTH = 200;

const replySchema = z.object({ memory: z.array(z.string()) });

/** Lit la réponse du coach : phrases nettoyées, sans doublon. null si la réponse est illisible. */
export function parseMemory(text: string): string[] | null {
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (!json) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  const parsed = replySchema.safeParse(raw);
  if (!parsed.success) return null;
  const notes: string[] = [];
  for (const item of parsed.data.memory) {
    const note = item
      .replace(/[*_#`]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!note || note.length > MAX_NOTE_LENGTH || notes.includes(note)) {
      continue;
    }
    notes.push(note);
  }
  return notes.slice(0, MAX_MEMORY_NOTES);
}

/**
 * Messages pas encore résumés. Une question sans réponse attend, et un message qui parle de se faire du mal
 * n'entre jamais dans la mémoire.
 */
export function pendingForMemory(
  messages: CoachMessage[],
  coveredUntil: string | null,
): CoachMessage[] {
  const pending = messages.filter(
    m => !m.crisis && (coveredUntil == null || m.at > coveredUntil),
  );
  while (pending.length && pending[pending.length - 1].role === 'user') {
    pending.pop();
  }
  return pending;
}

const clip = (text: string) => {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > MAX_MESSAGE_LENGTH
    ? `${clean.slice(0, MAX_MESSAGE_LENGTH)}…`
    : clean;
};

let running = false;
/** Dernier message d'une tentative ratée : on attend de nouveaux échanges avant de réessayer. */
let failedAt: string | null = null;

/** Demande au coach de mettre sa mémoire à jour quand assez d'échanges se sont ajoutés. */
export async function updateCoachMemory(): Promise<boolean> {
  const { coachMemory, name } = useSettingsStore.getState();
  if (running || !coachMemory || !env.isCoachConfigured) return false;
  const memory = useCoachMemoryStore.getState();
  const { messages, isThinking } = useCoachStore.getState();
  if (!memory.isHydrated || isThinking) return false;
  const pending = pendingForMemory(messages, memory.coveredUntil);
  if (pending.length < MEMORY_EVERY) return false;
  const recent = pending.slice(-MAX_INPUT_MESSAGES);
  const last = recent[recent.length - 1].at;
  if (last === failedAt) return false;

  running = true;
  try {
    const exchanges = recent
      .map(
        m => `${m.role === 'user' ? 'Personne' : 'Coach'} : ${clip(m.content)}`,
      )
      .join('\n');
    const reply = await askCoachWith(
      memorySystemPrompt(name, memory.notes, exchanges),
      [{ role: 'user', content: MEMORY_REQUEST }],
    );
    const notes = reply.ok ? parseMemory(reply.text) : null;
    if (!notes) {
      failedAt = last;
      return false;
    }
    // La mémoire a pu être effacée ou coupée pendant la demande.
    if (!useSettingsStore.getState().coachMemory) return false;
    await useCoachMemoryStore.getState().save(notes, last);
    return true;
  } finally {
    running = false;
  }
}

/** Met la mémoire à jour en arrière-plan, après les réponses du coach. */
export function startCoachMemory(): () => void {
  return useCoachStore.subscribe((state, previous) => {
    if (state.messages !== previous.messages && !state.isThinking) {
      updateCoachMemory().catch(() => undefined);
    }
  });
}
