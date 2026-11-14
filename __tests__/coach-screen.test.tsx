import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CoachScreen } from '@/screens/CoachScreen';
import { useCoachStore } from '@/stores/coach.store';
import { ThemeProvider } from '@/theme';

jest.mock('@/config/env', () => ({
  env: {
    syncUrl: 'https://script.google.com/macros/s/test/exec',
    syncToken: 'test-token',
    isCoachScript: true,
    isCoachLocal: false,
    isCoachConfigured: true,
  },
}));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('@/hooks/useKeyboardHeight', () => ({ useKeyboardHeight: () => 0 }));
jest.mock('@/stores/voice.store', () => ({
  useVoiceStore: () => ({
    phase: 'off',
    canListen: false,
    canSpeak: false,
    stop: jest.fn(),
  }),
}));

const fetchMock = jest.fn();
const rendered: ReactTestRenderer.ReactTestRenderer[] = [];
const response = (body: object) => ({ ok: true, json: async () => body });
const textOf = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  renderer.root
    .findAllByType(Text)
    .flatMap(node => node.props.children)
    .flat(Infinity)
    .join(' ')
    .replace(/\s+/g, ' ');

async function renderCoach() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <ThemeProvider>
        <CoachScreen />
      </ThemeProvider>,
    );
  });
  rendered.push(renderer);
  return renderer;
}

beforeEach(async () => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock;
  jest.spyOn(console, 'info').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  await AsyncStorage.clear();
  useCoachStore.setState({
    messages: [],
    error: null,
    isThinking: false,
    isHydrated: true,
    isOpen: true,
  });
});

afterEach(async () => {
  await ReactTestRenderer.act(async () => {
    rendered.splice(0).forEach(renderer => renderer.unmount());
  });
  jest.restoreAllMocks();
});

test('affiche le fournisseur reçu du script et le conserve après rechargement', async () => {
  fetchMock.mockResolvedValue(
    response({ ok: true, text: 'Prends une pause.', provider: 'openai' }),
  );
  await useCoachStore.getState().send('Bonjour');
  useCoachStore.setState({ messages: [], isHydrated: false });
  await useCoachStore.getState().hydrate();
  const renderer = await renderCoach();
  expect(textOf(renderer)).toContain('Prends une pause.');
  expect(textOf(renderer)).toContain('Réponse via OpenAI');
});

test('affiche les échecs par fournisseur et permet de réessayer', async () => {
  fetchMock
    .mockResolvedValueOnce(
      response({
        ok: false,
        error: 'Erreur interne à ne pas afficher',
        provider: 'openai',
        attempts: [
          { provider: 'anthropic', status: 401, reason: 'http' },
          { provider: 'openai', status: 503, reason: 'http' },
        ],
      }),
    )
    .mockResolvedValue(
      response({ ok: true, text: 'Je suis là.', provider: 'openai' }),
    );
  await useCoachStore.getState().send('Bonjour');
  const renderer = await renderCoach();
  expect(textOf(renderer)).toContain('Anthropic · Claude (HTTP 401)');
  expect(textOf(renderer)).toContain('OpenAI (HTTP 503)');
  expect(textOf(renderer)).not.toContain('Erreur interne');
  const retry = renderer.root.find(
    node =>
      node.props.title === 'Réessayer' &&
      typeof node.props.onPress === 'function',
  );
  await ReactTestRenderer.act(async () => {
    await retry.props.onPress();
  });
  expect(textOf(renderer)).toContain('Réponse via OpenAI');
  expect(textOf(renderer)).not.toContain('HTTP 503');
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test('reste compatible avec un script sans métadonnées de fournisseur', async () => {
  fetchMock.mockResolvedValue(
    response({ ok: true, text: 'Ancienne réponse.' }),
  );
  await useCoachStore.getState().send('Bonjour');
  const renderer = await renderCoach();
  expect(textOf(renderer)).toContain('Ancienne réponse.');
  expect(textOf(renderer)).not.toContain('Réponse via');
});
