import React from 'react';
import { Text, TextInput } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { CheckinForm } from '@/components/checkin/CheckinForm';
import { Button } from '@/components/ui/Button';
import { saveCheckin } from '@/services/journal.service';
import { hydrateDb } from '@/services/local-db.service';
import { planTomorrow } from '@/services/plan.service';
import { useCoachStore } from '@/stores/coach.store';
import { ThemeProvider } from '@/theme';
import { toDayKey } from '@/utils/dates';
import { showHint } from '@/utils/hint';

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return { ...actual, useNavigation: () => ({ navigate: jest.fn() }) };
});
jest.mock('@/utils/hint', () => ({ showHint: jest.fn() }));
// Le retour du coach après le bilan suppose un coach configuré.
jest.mock('@/config/env', () => ({
  env: { isCoachConfigured: true, isCoachScript: true },
}));
jest.mock('@/services/plan.service', () => ({ planTomorrow: jest.fn() }));

// Les rendus complets d'écran sont lents sur une machine chargée (CI, build Gradle en parallèle).
jest.setTimeout(20_000);

const TODAY = toDayKey();

async function render(element: React.ReactElement) {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <ThemeProvider>{element}</ThemeProvider>,
    );
  });
  return renderer!;
}

const texts = (r: ReactTestRenderer.ReactTestRenderer) =>
  r.root
    .findAllByType(Text)
    .map(t => t.props.children)
    .flat(Infinity)
    .join(' ');

/** Premier élément pressable portant ce libellé d'accessibilité. */
const byLabel = (r: ReactTestRenderer.ReactTestRenderer, label: string) =>
  r.root.findAll(
    node =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === 'function',
  )[0];

const press = async (
  r: ReactTestRenderer.ReactTestRenderer,
  accessibilityLabel: string,
) => {
  const target = byLabel(r, accessibilityLabel);
  await ReactTestRenderer.act(async () => target.props.onPress());
};

beforeEach(async () => {
  await hydrateDb();
  jest.clearAllMocks();
});

describe('bilan validé', () => {
  it('s’affiche en lecture seule, puis se modifie avec le crayon', async () => {
    const reactToBilan = jest.fn();
    useCoachStore.setState({ reactToBilan });
    await saveCheckin(TODAY, {
      mood: 4,
      stress: 2,
      gratitude: 'Un repas en famille',
      evening_done: 1,
    });
    const r = await render(<CheckinForm date={TODAY} />);

    expect(texts(r)).toContain('Bilan validé');
    expect(texts(r)).toContain('Un repas en famille');
    expect(r.root.findAllByType(TextInput)).toHaveLength(0);

    await press(r, 'Modifier le bilan');
    expect(r.root.findAllByType(TextInput).length).toBeGreaterThan(0);
    expect(texts(r)).toContain('Tu modifies un bilan validé');

    await press(r, '✓ Terminer les modifications');
    expect(texts(r)).toContain('Bilan validé');
    expect(reactToBilan).not.toHaveBeenCalled();
    expect(planTomorrow).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => r.unmount());
  });

  it('montre le formulaire tant que le bilan n’est pas validé', async () => {
    const r = await render(<CheckinForm date="2026-01-15" />);
    expect(texts(r)).not.toContain('Bilan validé');
    expect(texts(r)).toContain('Valider le bilan du soir');
    await ReactTestRenderer.act(async () => r.unmount());
  });
});

describe('appui long', () => {
  it('donne le titre d’un bouton', async () => {
    const r = await render(
      <Button title="🎤" accessibilityLabel="Parler" onPress={() => {}} />,
    );
    const target = r.root.findAll(
      node =>
        node.props.accessibilityLabel === 'Parler' &&
        typeof node.props.onLongPress === 'function',
    )[0];
    await ReactTestRenderer.act(async () => target.props.onLongPress());
    expect(showHint).toHaveBeenCalledWith('Parler');
  });
});
