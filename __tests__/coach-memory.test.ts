import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  MEMORY_EVERY,
  parseMemory,
  pendingForMemory,
  updateCoachMemory,
} from '@/services/coach-memory.service';
import { askCoach } from '@/services/coach.service';
import { useCoachMemoryStore } from '@/stores/coach-memory.store';
import { useCoachStore, type CoachMessage } from '@/stores/coach.store';
import { useSettingsStore } from '@/stores/settings.store';

const mockEnv = {
  coachEndpoint: 'http://127.0.0.1:1234/v1/chat/completions',
  coachModel: 'modele-local',
  coachToken: '',
  isCoachLocal: true,
  isCoachScript: false,
  isCoachConfigured: true,
};
jest.mock('@/config/env', () => ({
  get env() {
    return mockEnv;
  },
}));

const fetchMock = jest.fn();
const answer = (content: string) => ({
  ok: true,
  status: 200,
  json: async () => ({
    choices: [{ message: { content }, finish_reason: 'stop' }],
  }),
});
const systemOf = (call: number) =>
  JSON.parse(fetchMock.mock.calls[call][1].body).messages[0].content as string;

const talk = (count: number, from = 0): CoachMessage[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `m${from + i}`,
    role: (from + i) % 2 === 0 ? 'user' : 'assistant',
    content: `message ${from + i}`,
    at: `2026-11-10T08:${String(from + i).padStart(2, '0')}:00.000Z`,
  }));

describe('mémoire du coach', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    fetchMock.mockReset();
    (globalThis as { fetch: unknown }).fetch = fetchMock;
    useCoachStore.setState({ messages: [], isThinking: false });
    useCoachMemoryStore.setState({
      notes: [],
      coveredUntil: null,
      isHydrated: true,
    });
    await useSettingsStore
      .getState()
      .update({ coachMemory: true, name: 'Test', profile: 'masculin' });
  });

  it('lit une réponse JSON, nettoie et retire les doublons', () => {
    expect(
      parseMemory(
        'Voici : {"memory": ["**Il marche** chaque matin.", " Il marche chaque matin. ", ""]}',
      ),
    ).toEqual(['Il marche chaque matin.']);
    expect(parseMemory('pas de json')).toBeNull();
    expect(parseMemory('{"memory": "texte"}')).toBeNull();
  });

  it('attend la réponse du coach et écarte les messages de détresse', () => {
    const messages = talk(5);
    messages[2] = { ...messages[2], crisis: true };
    // Le dernier message est une question sans réponse.
    expect(pendingForMemory(messages, null).map(m => m.id)).toEqual([
      'm0',
      'm1',
      'm3',
    ]);
    expect(pendingForMemory(messages, messages[1].at).map(m => m.id)).toEqual([
      'm3',
    ]);
  });

  it('ne demande rien avant assez de nouveaux échanges', async () => {
    useCoachStore.setState({ messages: talk(MEMORY_EVERY - 2) });
    expect(await updateCoachMemory()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('met la mémoire à jour, puis attend de nouveaux échanges', async () => {
    const messages = talk(MEMORY_EVERY);
    useCoachStore.setState({ messages });
    fetchMock.mockResolvedValue(
      answer('{"memory": ["Il veut dormir avant 23 h."]}'),
    );
    expect(await updateCoachMemory()).toBe(true);
    expect(systemOf(0)).toContain('Personne : message 0');
    expect(useCoachMemoryStore.getState()).toMatchObject({
      notes: ['Il veut dormir avant 23 h.'],
      coveredUntil: messages[messages.length - 1].at,
    });
    expect(await updateCoachMemory()).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // La mémoire survit au redémarrage.
    useCoachMemoryStore.setState({ notes: [], isHydrated: false });
    await useCoachMemoryStore.getState().hydrate();
    expect(useCoachMemoryStore.getState().notes).toHaveLength(1);
  });

  it('garde l’ancienne mémoire si la réponse est illisible, sans insister', async () => {
    useCoachStore.setState({ messages: talk(MEMORY_EVERY) });
    useCoachMemoryStore.setState({ notes: ['Ancienne note.'] });
    fetchMock.mockResolvedValue(answer('Je ne sais pas.'));
    expect(await updateCoachMemory()).toBe(false);
    expect(await updateCoachMemory()).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(useCoachMemoryStore.getState().notes).toEqual(['Ancienne note.']);
  });

  it('joint la mémoire aux questions, sauf si elle est coupée', async () => {
    useCoachMemoryStore.setState({ notes: ['Il veut dormir avant 23 h.'] });
    fetchMock.mockResolvedValue(answer('Réponse.'));
    await askCoach([{ role: 'user', content: 'Question' }]);
    expect(systemOf(0)).toContain('<memoire>\n- Il veut dormir avant 23 h.');

    await useSettingsStore.getState().update({ coachMemory: false });
    await askCoach([{ role: 'user', content: 'Question' }]);
    expect(systemOf(1)).not.toContain('<memoire>');
    expect(await updateCoachMemory()).toBe(false);
  });

  it('efface sans reconstruire la mémoire depuis les anciens messages', async () => {
    useCoachStore.setState({ messages: talk(MEMORY_EVERY) });
    useCoachMemoryStore.setState({ notes: ['Note.'] });
    await useCoachMemoryStore.getState().clear();
    expect(useCoachMemoryStore.getState().notes).toEqual([]);
    expect(await updateCoachMemory()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
