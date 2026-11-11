import { PermissionsAndroid, Platform } from 'react-native';
import { create } from 'zustand';
import { forSpeech, VOICE_ERRORS } from '@/content/coach';
import NativeCoachVoice from '@/specs/NativeCoachVoice';
import { useCoachStore } from './coach.store';

export type VoicePhase = 'off' | 'listening' | 'thinking' | 'speaking';

type VoiceState = {
  phase: VoicePhase;
  /** Texte reconnu pendant que la personne parle. */
  partial: string;
  /** Message du coach en cours de lecture. */
  speakingId: string | null;
  error: string | null;
  canListen: boolean;
  canSpeak: boolean;
  onDevice: boolean;
  load: () => Promise<void>;
  /** Démarre une conversation : écoute, réponse lue, puis nouvelle écoute. */
  start: () => Promise<void>;
  /** Lit un message sans ouvrir le micro. */
  read: (id: string, text: string) => void;
  stop: () => void;
};

export const useVoiceStore = create<VoiceState>((set, get) => {
  let conversing = false;

  const end = (error: string | null = null) => {
    conversing = false;
    set({ phase: 'off', partial: '', speakingId: null, error });
  };

  const listen = () => {
    set({ phase: 'listening', partial: '', speakingId: null, error: null });
    NativeCoachVoice?.startListening();
  };

  const answer = async (text: string) => {
    set({ phase: 'thinking', partial: '' });
    await useCoachStore.getState().send(text);
    if (get().phase !== 'thinking') return;
    const { messages } = useCoachStore.getState();
    const last = messages[messages.length - 1];
    if (last?.role !== 'assistant') {
      end();
      return;
    }
    set({ phase: 'speaking', speakingId: last.id });
    NativeCoachVoice?.speak(
      forSpeech(last.content, messages[messages.length - 2]?.crisis),
    );
  };

  NativeCoachVoice?.onPartialText(partial => set({ partial }));

  NativeCoachVoice?.onFinalText(text => {
    if (get().phase !== 'listening') return;
    if (text.trim()) answer(text);
    else end();
  });

  NativeCoachVoice?.onSpeakDone(() => {
    if (get().phase !== 'speaking') return;
    if (conversing) listen();
    else end();
  });

  NativeCoachVoice?.onVoiceError(code => {
    // Le silence termine la conversation, ce n'est pas une panne.
    end(
      code === 'no-speech' ? null : VOICE_ERRORS[code] ?? VOICE_ERRORS.unknown,
    );
    get().load();
  });

  return {
    phase: 'off',
    partial: '',
    speakingId: null,
    error: null,
    canListen: false,
    canSpeak: false,
    onDevice: false,

    load: async () => {
      try {
        const status = await NativeCoachVoice?.getStatus();
        if (status) set(status);
      } catch {
        set({ canListen: false, canSpeak: false, onDevice: false });
      }
    },

    start: async () => {
      if (Platform.OS === 'android') {
        const answerToPrompt = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        );
        if (answerToPrompt !== PermissionsAndroid.RESULTS.GRANTED) {
          end(VOICE_ERRORS.permission);
          return;
        }
      }
      conversing = true;
      listen();
    },

    read: (id, text) => {
      if (get().phase === 'listening') NativeCoachVoice?.stopListening();
      conversing = false;
      set({ phase: 'speaking', speakingId: id, error: null });
      NativeCoachVoice?.speak(forSpeech(text));
    },

    stop: () => {
      if (get().phase === 'off') return;
      NativeCoachVoice?.stopListening();
      NativeCoachVoice?.stopSpeaking();
      end();
    },
  };
});
