import type { CodegenTypes, TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export type VoiceStatus = {
  canListen: boolean;
  canSpeak: boolean;
  /** La reconnaissance tourne sur le téléphone, sans envoyer l'audio. */
  onDevice: boolean;
};

export interface Spec extends TurboModule {
  getStatus(): Promise<VoiceStatus>;
  startListening(): void;
  stopListening(): void;
  speak(text: string): void;
  stopSpeaking(): void;
  readonly onPartialText: CodegenTypes.EventEmitter<string>;
  readonly onFinalText: CodegenTypes.EventEmitter<string>;
  readonly onSpeakDone: CodegenTypes.EventEmitter<void>;
  readonly onVoiceError: CodegenTypes.EventEmitter<string>;
}

// Absent sur iOS et dans les anciens APK : l'app masque alors les boutons de voix.
export default TurboModuleRegistry.get<Spec>('CoachVoice');
