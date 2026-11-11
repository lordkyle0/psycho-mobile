import { CRISIS_NOTICE, forSpeech, VOICE_ERRORS } from '@/content/coach';
import NativeCoachVoice from '@/specs/NativeCoachVoice';
import { useCoachStore, type CoachMessage } from '@/stores/coach.store';
import { useVoiceStore } from '@/stores/voice.store';

jest.mock('@/specs/NativeCoachVoice', () => {
  const listeners: Record<string, (value?: string) => void> = {};
  const on = (name: string) => (listener: (value?: string) => void) => {
    listeners[name] = listener;
  };
  return {
    __esModule: true,
    default: {
      listeners,
      getStatus: jest.fn(async () => ({
        canListen: true,
        canSpeak: true,
        onDevice: true,
      })),
      startListening: jest.fn(),
      stopListening: jest.fn(),
      speak: jest.fn(),
      stopSpeaking: jest.fn(),
      onPartialText: on('partial'),
      onFinalText: on('final'),
      onSpeakDone: on('done'),
      onVoiceError: on('error'),
    },
  };
});

type FakeVoice = typeof NativeCoachVoice & {
  listeners: Record<string, (value?: string) => void>;
  startListening: jest.Mock;
  stopListening: jest.Mock;
  speak: jest.Mock;
  stopSpeaking: jest.Mock;
};
const voice = NativeCoachVoice as FakeVoice;
const emit = (name: string, value?: string) => voice.listeners[name](value);
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

const message = (
  role: CoachMessage['role'],
  content: string,
  crisis?: boolean,
): CoachMessage => ({ id: content, role, content, at: '', crisis });

/** Remplace l'appel au coach : la réponse est ajoutée comme le ferait le vrai service. */
function coachAnswers(reply: string | null, crisis?: boolean) {
  useCoachStore.setState({
    messages: [],
    send: async text =>
      useCoachStore.setState({
        messages: [
          message('user', text, crisis),
          ...(reply ? [message('assistant', reply)] : []),
        ],
      }),
  });
}

beforeEach(async () => {
  jest.clearAllMocks();
  useVoiceStore.setState({
    phase: 'off',
    partial: '',
    speakingId: null,
    error: null,
  });
  coachAnswers('Respire.');
  await useVoiceStore.getState().load();
});

describe('conversation à la voix', () => {
  it('écoute, envoie, lit la réponse puis réécoute', async () => {
    await useVoiceStore.getState().start();
    expect(useVoiceStore.getState().phase).toBe('listening');

    emit('partial', 'Com');
    expect(useVoiceStore.getState().partial).toBe('Com');

    emit('final', 'Comment rester calme ?');
    await flush();
    expect(voice.speak).toHaveBeenCalledWith('Respire.');
    expect(useVoiceStore.getState()).toMatchObject({
      phase: 'speaking',
      speakingId: 'Respire.',
    });

    emit('done');
    expect(useVoiceStore.getState()).toMatchObject({
      phase: 'listening',
      speakingId: null,
    });
    expect(voice.startListening).toHaveBeenCalledTimes(2);
  });

  it('s’arrête sans erreur quand la personne ne dit rien', async () => {
    await useVoiceStore.getState().start();
    emit('error', 'no-speech');
    expect(useVoiceStore.getState()).toMatchObject({
      phase: 'off',
      error: null,
    });
  });

  it('ne lit pas une réponse arrivée après l’arrêt', async () => {
    await useVoiceStore.getState().start();
    emit('final', 'Question');
    useVoiceStore.getState().stop();
    await flush();
    expect(voice.speak).not.toHaveBeenCalled();
  });

  it('ne relance pas le micro si le coach n’a pas répondu', async () => {
    coachAnswers(null);
    await useVoiceStore.getState().start();
    emit('final', 'Question');
    await flush();
    expect(useVoiceStore.getState().phase).toBe('off');
    expect(voice.startListening).toHaveBeenCalledTimes(1);
  });

  it('lit aussi le message d’aide en cas de détresse', async () => {
    coachAnswers('Appelle quelqu’un.', true);
    await useVoiceStore.getState().start();
    emit('final', 'Je veux mourir');
    await flush();
    expect(voice.speak).toHaveBeenCalledWith(
      `Appelle quelqu’un. ${CRISIS_NOTICE}`,
    );
  });

  it('traduit les pannes en message lisible', async () => {
    await useVoiceStore.getState().start();
    emit('error', 'busy');
    expect(useVoiceStore.getState().error).toBe(VOICE_ERRORS.busy);
  });
});

describe('lecture d’un message', () => {
  it('lit sans ouvrir le micro', () => {
    useVoiceStore.getState().read('m1', 'Un message');
    expect(voice.speak).toHaveBeenCalledWith('Un message');
    expect(useVoiceStore.getState().speakingId).toBe('m1');
    emit('done');
    expect(useVoiceStore.getState()).toMatchObject({
      phase: 'off',
      speakingId: null,
    });
    expect(voice.startListening).not.toHaveBeenCalled();
  });

  it('coupe le micro si une lecture démarre pendant l’écoute', async () => {
    await useVoiceStore.getState().start();
    useVoiceStore.getState().read('m1', 'Un message');
    expect(voice.stopListening).toHaveBeenCalledTimes(1);
  });

  it('ne dicte pas les marques Markdown', () => {
    expect(forSpeech('**Bravo** pour `ça`')).toBe('Bravo pour ça');
  });
});
