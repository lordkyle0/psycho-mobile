import {
  nextOccurrence,
  planReminders,
} from '@/services/notifications.service';

const settings = {
  morning: { enabled: true, hour: 7, minute: 0 },
  evening: { enabled: true, hour: 21, minute: 30 },
  smartReminders: true,
};
const nothingDone = { morningDone: false, eveningDone: false, streak: 0 };
const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 10, day, hour, minute, 0, 0);

describe('rappels adaptés', () => {
  it('sonne aujourd’hui si l’heure n’est pas passée, sinon demain', () => {
    const time = { enabled: true, hour: 21, minute: 30 };
    expect(nextOccurrence(time, at(10, 12))).toBe(at(10, 21, 30).getTime());
    expect(nextOccurrence(time, at(10, 22))).toBe(at(11, 21, 30).getTime());
    expect(nextOccurrence(time, at(10, 12), true)).toBe(
      at(11, 21, 30).getTime(),
    );
  });

  it('garde les deux rappels du jour quand rien n’est fait', () => {
    expect(planReminders(settings, nothingDone, at(10, 6))).toEqual({
      morningAt: at(10, 7).getTime(),
      eveningAt: at(10, 21, 30).getTime(),
      catchUpAt: null,
    });
  });

  it('saute le rappel du soir quand le bilan est déjà validé', () => {
    const plan = planReminders(
      settings,
      { morningDone: true, eveningDone: true, streak: 1 },
      at(10, 18),
    );
    expect(plan.morningAt).toBe(at(11, 7).getTime());
    expect(plan.eveningAt).toBe(at(11, 21, 30).getTime());
  });

  it('ne saute rien quand les rappels adaptés sont coupés', () => {
    const plan = planReminders(
      { ...settings, smartReminders: false },
      { morningDone: true, eveningDone: true, streak: 5 },
      at(10, 18),
    );
    expect(plan).toEqual({
      morningAt: at(11, 7).getTime(),
      eveningAt: at(10, 21, 30).getTime(),
      catchUpAt: null,
    });
  });

  it('prévoit un rattrapage à 23 h quand une série risque de s’arrêter', () => {
    const plan = planReminders(
      settings,
      { morningDone: false, eveningDone: false, streak: 4 },
      at(10, 18),
    );
    expect(plan.catchUpAt).toBe(at(10, 23).getTime());
  });

  it('reporte le rattrapage à demain quand la journée compte déjà', () => {
    const plan = planReminders(
      settings,
      { morningDone: true, eveningDone: false, streak: 4 },
      at(10, 18),
    );
    expect(plan.catchUpAt).toBe(at(11, 23).getTime());
  });

  it('ne prévoit pas de rattrapage sans série, ni une fois l’heure passée', () => {
    const risk = { morningDone: false, eveningDone: false, streak: 4 };
    expect(
      planReminders(settings, { ...risk, streak: 1 }, at(10, 18)).catchUpAt,
    ).toBeNull();
    expect(planReminders(settings, risk, at(10, 23, 15)).catchUpAt).toBeNull();
  });

  it('plafonne le rattrapage à 23 h 30 et l’abandonne si le rappel est plus tard', () => {
    const risk = { morningDone: false, eveningDone: false, streak: 4 };
    const late = (hour: number, minute: number) => ({
      ...settings,
      evening: { enabled: true, hour, minute },
    });
    expect(planReminders(late(22, 30), risk, at(10, 18)).catchUpAt).toBe(
      at(10, 23, 30).getTime(),
    );
    expect(planReminders(late(23, 45), risk, at(10, 18)).catchUpAt).toBeNull();
  });

  it('ne prévoit rien pour un rappel désactivé', () => {
    const off = { enabled: false, hour: 7, minute: 0 };
    expect(
      planReminders(
        { ...settings, morning: off, evening: off },
        { morningDone: false, eveningDone: false, streak: 4 },
        at(10, 6),
      ),
    ).toEqual({ morningAt: null, eveningAt: null, catchUpAt: null });
  });
});
