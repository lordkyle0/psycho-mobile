import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  COACH_UNAVAILABLE,
  coachPrivacyNote,
  INTERRUPTED_REPLY,
  needsCrisisNotice,
} from '@/content/coach';
import {
  askCoach,
  buildCoachContext,
  normalizeTurns,
} from '@/services/coach.service';
import { saveCheckin } from '@/services/journal.service';
import { countDirty, hydrateDb } from '@/services/local-db.service';
import {
  selectUnread,
  useCoachStore,
  weekReviewOf,
} from '@/stores/coach.store';
import { isPrivateUrl } from '@/utils/private-url';

const STORAGE_KEY = '@psycho/coach';
const COACH_URL = 'http://127.0.0.1:1234/v1';
const SCRIPT_URL = 'https://script.google.com/macros/s/abc/exec';
const QUESTION = [{ role: 'user' as const, content: 'Bonjour' }];

// react-native-dotenv injecte le .env local à la compilation : on fixe la configuration du test.
const mockEnv = {
  coachEndpoint: 'http://127.0.0.1:1234/v1/chat/completions',
  coachModel: 'modele-local',
  coachToken: '',
  syncUrl: SCRIPT_URL,
  syncToken: 'jeton',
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
const answer = (content: string | null, finish = 'stop') => ({
  ok: true,
  status: 200,
  json: async () => ({
    choices: [{ message: { content }, finish_reason: finish }],
  }),
});
const scriptAnswer = (body: object) => ({
  ok: true,
  status: 200,
  json: async () => body,
});
const calledUrl = (call: number) => String(fetchMock.mock.calls[call][0]);

beforeEach(async () => {
  (globalThis as unknown as { fetch: jest.Mock }).fetch = fetchMock;
  fetchMock.mockReset();
  mockEnv.isCoachConfigured = true;
  mockEnv.isCoachLocal = true;
  mockEnv.isCoachScript = false;
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  await AsyncStorage.clear();
  await hydrateDb();
  useCoachStore.setState({ isOpen: false });
  await useCoachStore.getState().hydrate();
});

describe('adresse du serveur', () => {
  it.each([
    'http://127.0.0.1:1234/v1',
    'http://localhost:1234/v1',
    'http://10.0.2.2:1234/v1',
    'http://192.168.1.20:1234/v1',
    'http://172.20.0.5:11434/v1',
    'http://100.101.102.103:1234/v1',
    'https://mon-pc.tailnet-abc.ts.net/v1',
  ])('accepte %s', url => {
    expect(isPrivateUrl(url)).toBe(true);
  });

  it.each([
    '',
    'https://api.anthropic.com/v1',
    'https://generativelanguage.googleapis.com/v1beta/openai',
    'https://openrouter.ai/api/v1',
    'http://8.8.8.8/v1',
    'http://172.32.0.1/v1',
    'http://100.128.0.1/v1',
    'http://999.0.0.1/v1',
    'http://127.0.0.1.nip.io/v1',
    'http://localhost@api.anthropic.com/v1',
    'http://localhost.evil.com/v1',
    'https://ts.net.evil.com/v1',
    'ftp://127.0.0.1/v1',
  ])('refuse %s', url => {
    expect(isPrivateUrl(url)).toBe(false);
  });
});

describe('demande au coach', () => {
  it('interroge seulement le serveur privé, avec le carnet', async () => {
    await saveCheckin('2026-10-31', { stress: 4, lessons: 'Moins courir' });
    fetchMock.mockResolvedValue(answer('Respire.'));

    const reply = await askCoach(QUESTION, '2026-10-31');

    expect(reply).toEqual({ ok: true, text: 'Respire.', provider: 'local' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(`${COACH_URL}/chat/completions`);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.model).toBe('modele-local');
    expect(body.max_tokens).toBeGreaterThanOrEqual(2048);
    expect(body.messages[0].role).toBe('system');
    expect(body.messages[0].content).toContain('stress 4/5');
    expect(body.messages[0].content).toContain('Moins courir');
  });

  it("n'essaie aucun autre service si le serveur échoue", async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    const reply = await askCoach(QUESTION);
    expect(reply.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("n'envoie rien si le coach n'est pas configuré", async () => {
    mockEnv.isCoachConfigured = false;
    const reply = await askCoach(QUESTION);
    expect(reply.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('signale une réponse vide quand le raisonnement épuise le budget', async () => {
    fetchMock.mockResolvedValue(answer('', 'length'));
    const reply = await askCoach(QUESTION);
    expect(reply).toMatchObject({ ok: false });
    expect(reply.ok ? '' : reply.message).toContain('réfléchir');
  });

  it('retire le raisonnement resté dans le texte', async () => {
    fetchMock.mockResolvedValue(answer('<think>hmm</think>\nCourt pas.'));
    expect(await askCoach(QUESTION)).toEqual({
      ok: true,
      text: 'Court pas.',
      provider: 'local',
    });
  });

  it('garde le détail d’un refus du serveur hors de l’écran', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401 });
    const reply = await askCoach(QUESTION);
    expect(reply).toMatchObject({ ok: false, message: COACH_UNAVAILABLE });
  });
});

describe('passage par le script', () => {
  beforeEach(() => {
    mockEnv.isCoachScript = true;
  });

  it('envoie le carnet au script avec le jeton, sans aucune clé', async () => {
    await saveCheckin('2026-10-31', { stress: 4 });
    fetchMock.mockResolvedValue(scriptAnswer({ ok: true, text: 'Respire.' }));

    const reply = await askCoach(QUESTION, '2026-10-31');

    expect(reply).toEqual({ ok: true, text: 'Respire.' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(calledUrl(0)).toBe(SCRIPT_URL);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ token: 'jeton', action: 'coach' });
    expect(body.system).toContain('stress 4/5');
    expect(body.messages).toEqual(QUESTION);
  });

  it('garde le serveur privé en dernier recours', async () => {
    fetchMock
      .mockResolvedValueOnce(scriptAnswer({ ok: false, error: 'Panne.' }))
      .mockResolvedValue(answer('Le serveur répond.'));

    expect(await askCoach(QUESTION)).toEqual({
      ok: true,
      text: 'Le serveur répond.',
      provider: 'local',
    });
    expect(calledUrl(1)).toBe(`${COACH_URL}/chat/completions`);
  });

  it('ne contourne pas un refus de sécurité avec le serveur privé', async () => {
    fetchMock.mockResolvedValue(
      scriptAnswer({ ok: false, final: true, error: 'Refus.' }),
    );

    const reply = await askCoach(QUESTION);

    expect(reply).toMatchObject({ ok: false, final: true, message: 'Refus.' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retire le gras que l’écran afficherait tel quel', async () => {
    fetchMock.mockResolvedValue(
      scriptAnswer({ ok: true, text: 'Dors **7 h** ce soir.' }),
    );

    expect(await askCoach(QUESTION)).toEqual({
      ok: true,
      text: 'Dors 7 h ce soir.',
    });
  });

  it('ne montre pas qu’un script n’est pas à jour', async () => {
    mockEnv.isCoachLocal = false;
    fetchMock.mockResolvedValue(
      scriptAnswer({ ok: true, serverTime: 'x', changes: {} }),
    );

    const reply = await askCoach(QUESTION);

    expect(reply).toMatchObject({ ok: false, message: COACH_UNAVAILABLE });
  });

  it('ne montre pas les erreurs de configuration du script', async () => {
    mockEnv.isCoachLocal = false;
    fetchMock.mockResolvedValue(
      scriptAnswer({ ok: false, error: 'Ajoute CLAUDE_API_KEY' }),
    );

    const reply = await askCoach(QUESTION);

    expect(reply).toMatchObject({ ok: false, message: COACH_UNAVAILABLE });
  });

  it('ne prétend pas que rien n’est parti quand le script a été essayé', async () => {
    mockEnv.isCoachLocal = false;
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));

    const reply = await askCoach(QUESTION);

    expect(reply.ok ? '' : reply.message).toContain('injoignable');
    expect(reply.ok ? '' : reply.message).not.toContain('Rien');
  });

  it('dit où partent les données', () => {
    expect(coachPrivacyNote(true)).toContain('Anthropic');
    expect(coachPrivacyNote(true)).toContain('OpenAI');
    expect(coachPrivacyNote(true)).toContain('Google');
    expect(coachPrivacyNote(false)).toContain('ton ordinateur');
  });
});

describe('conversation', () => {
  it('alterne les rôles en fusionnant les messages consécutifs', () => {
    expect(
      normalizeTurns([
        { role: 'assistant', content: 'a' },
        { role: 'user', content: 'b' },
        { role: 'user', content: 'c' },
        { role: 'assistant', content: 'd' },
        { role: 'user', content: 'e' },
      ]).map(t => [t.role, t.content]),
    ).toEqual([
      ['user', 'b\n\nc'],
      ['assistant', 'd'],
      ['user', 'e'],
    ]);
  });

  it('commence par un message utilisateur après la coupe des anciens', () => {
    const turns = Array.from({ length: 21 }, (_, i) => ({
      role: i % 2 === 0 ? ('user' as const) : ('assistant' as const),
      content: String(i),
    }));
    const kept = normalizeTurns(turns);
    expect(kept[0].role).toBe('user');
    expect(kept[kept.length - 1].content).toBe('20');
    expect(kept.length).toBeLessThanOrEqual(12);
  });

  it('garde la conversation hors de la synchronisation Google Sheets', async () => {
    fetchMock.mockResolvedValue(answer('Réponse.'));
    await useCoachStore.getState().send('Ma question');
    expect(useCoachStore.getState().messages).toHaveLength(2);
    expect(countDirty()).toBe(0);
    const keys = await AsyncStorage.getAllKeys();
    expect(keys.filter(k => k.startsWith('@psycho/db/'))).toEqual([]);
  });

  it('survit au redémarrage puis s’efface', async () => {
    fetchMock.mockResolvedValue(answer('Réponse.'));
    await useCoachStore.getState().send('Ma question');
    await useCoachStore.getState().hydrate();
    expect(useCoachStore.getState().messages).toHaveLength(2);
    await useCoachStore.getState().clear();
    await useCoachStore.getState().hydrate();
    expect(useCoachStore.getState().messages).toEqual([]);
  });

  it('garde la question et permet de réessayer après une panne', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
    await useCoachStore.getState().send('Ma question');
    expect(useCoachStore.getState().error).toContain('injoignable');
    expect(useCoachStore.getState().messages).toHaveLength(1);

    fetchMock.mockResolvedValue(answer('Me revoilà.'));
    await useCoachStore.getState().retry();
    expect(useCoachStore.getState().error).toBeNull();
    expect(useCoachStore.getState().messages[1].content).toBe('Me revoilà.');
  });

  it('propose de redemander une réponse interrompue par la fermeture', async () => {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([{ id: '1', role: 'user', content: 'Question', at: '' }]),
    );
    await useCoachStore.getState().hydrate();
    expect(useCoachStore.getState().error).toBe(INTERRUPTED_REPLY);
  });
});

describe('badge du bouton flottant', () => {
  const unread = () => selectUnread(useCoachStore.getState());

  it('compte une réponse reçue écran fermé, même après un redémarrage', async () => {
    fetchMock.mockResolvedValue(answer('Réponse.'));
    await useCoachStore.getState().send('Question');
    expect(unread()).toBe(1);
    await useCoachStore.getState().hydrate();
    expect(unread()).toBe(1);
  });

  it('s’efface pour de bon à l’ouverture de l’écran', async () => {
    fetchMock.mockResolvedValue(answer('Réponse.'));
    await useCoachStore.getState().send('Question');
    useCoachStore.getState().setOpen(true);
    expect(unread()).toBe(0);
    await useCoachStore.getState().hydrate();
    expect(unread()).toBe(0);
  });

  it('ignore une réponse reçue écran ouvert', async () => {
    fetchMock.mockResolvedValue(answer('Réponse.'));
    useCoachStore.getState().setOpen(true);
    await useCoachStore.getState().send('Question');
    expect(unread()).toBe(0);
  });
});

describe('retour après le bilan', () => {
  const BILAN = '2026-11-02';
  const react = (crisis = false) =>
    useCoachStore.getState().reactToBilan(BILAN, crisis);

  it('prépare un retour non lu, une seule fois par bilan', async () => {
    fetchMock.mockResolvedValue(answer('Belle constance.'));
    await react();
    await react();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const { messages } = useCoachStore.getState();
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({ role: 'user', bilanDate: BILAN });
    expect(messages[1]).toMatchObject({ role: 'assistant', unread: true });
  });

  it('ne laisse aucune trace si le service échoue', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    await react();

    expect(useCoachStore.getState()).toMatchObject({
      messages: [],
      error: null,
    });
    await useCoachStore.getState().hydrate();
    expect(useCoachStore.getState().messages).toEqual([]);
  });

  it('ne remplace pas une conversation pas encore relue', async () => {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        { id: '1', role: 'user', content: 'Ancienne', at: '' },
        { id: '2', role: 'assistant', content: 'Réponse', at: '' },
      ]),
    );
    useCoachStore.setState({ messages: [], isHydrated: false });
    fetchMock.mockResolvedValue(answer('Belle constance.'));
    await react();

    expect(useCoachStore.getState().messages).toHaveLength(4);
  });

  it('garde le message d’aide quand le bilan l’exige', async () => {
    fetchMock.mockResolvedValue(answer('Parle à quelqu’un.'));
    await react(true);
    expect(useCoachStore.getState().messages[0].crisis).toBe(true);
  });
});

describe('synthèse de la semaine', () => {
  const SUNDAY = '2026-11-08';
  const WEEK = '2026-W45';
  const review = () => useCoachStore.getState().reviewWeek(WEEK, 'Semaine 45');

  it('remplace le retour du soir le dimanche, une seule fois', async () => {
    fetchMock.mockResolvedValue(answer('Ta semaine en trois points.'));
    await useCoachStore.getState().reactToBilan(SUNDAY, false);
    await useCoachStore.getState().reactToBilan(SUNDAY, false);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const { messages } = useCoachStore.getState();
    expect(messages[0]).toMatchObject({ bilanDate: SUNDAY, weekKey: WEEK });
    expect(messages[0].content).toContain('Semaine 45');
    expect(weekReviewOf(messages, WEEK)?.content).toBe(
      'Ta semaine en trois points.',
    );
  });

  it('ne redemande pas une synthèse déjà faite à la main', async () => {
    fetchMock.mockResolvedValue(answer('Synthèse.'));
    expect(await review()).toBe(true);
    expect(await review()).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Le bilan du dimanche reçoit alors son retour habituel.
    await useCoachStore.getState().reactToBilan(SUNDAY, false);
    const last = useCoachStore.getState().messages[2];
    expect(last).toMatchObject({ bilanDate: SUNDAY });
    expect(last.weekKey).toBeUndefined();
  });

  it('signale un échec sans rien laisser dans la conversation', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    expect(await review()).toBe(false);
    expect(useCoachStore.getState().messages).toEqual([]);
    expect(weekReviewOf([], WEEK)).toBeUndefined();
  });
});

describe('détresse', () => {
  it.each([
    'je pense au suicide',
    "j'ai envie d’en finir",
    'je veux mourir',
    'je n’ai plus envie de vivre',
    'j’ai peur de me faire du mal',
  ])('reconnaît « %s »', text => {
    expect(needsCrisisNotice(text)).toBe(true);
  });

  it.each(['je veux finir ce projet', 'une journée mortelle au travail'])(
    'ignore « %s »',
    text => {
      expect(needsCrisisNotice(text)).toBe(false);
    },
  );

  it('affiche le message même si le serveur est éteint', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    await useCoachStore.getState().send('je veux mourir');
    expect(useCoachStore.getState().messages[0].crisis).toBe(true);
  });
});

describe('résumé du carnet', () => {
  it('reste utilisable sans aucune donnée', () => {
    const context = buildCoachContext('2026-10-31', 'integral');
    expect(context).toContain('Bilans des 7 derniers jours :\n- aucun');
    expect(context).toContain('Objectifs en cours :\n- aucun');
  });

  it('tronque les notes très longues', async () => {
    await saveCheckin('2026-10-31', { notes: 'x'.repeat(5000) });
    const context = buildCoachContext('2026-10-31', 'integral');
    expect(context.length).toBeLessThan(3000);
  });
});
