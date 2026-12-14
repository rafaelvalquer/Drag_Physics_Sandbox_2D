import { describe, expect, it } from 'vitest';
import { compareMetric, compareReading, compareRevLimit, compareThermal, formatReading, WORKSHOP_METRICS as M } from '../../../src/ui/workshop/WorkshopMetrics';

describe('comparador da oficina', () => {
  it.each([
    [M.power, 323, 345, 22, 'improvement'],
    [M.power, 323, 321.6, -1.4, 'regression'],
    [M.torque, 280, 315, 35, 'improvement'],
    [M.torque, 280, 260, -20, 'regression'],
    [M.mass, 1342, 1310, -32, 'improvement'],
    [M.mass, 1342, 1360, 18, 'regression'],
    [M.t402, 15.42, 14.98, -0.44, 'improvement'],
    [M.t402, 14.98, 15.42, 0.44, 'regression'],
    [M.t100to200, 12, 11, -1, 'improvement'],
    [M.grip, 1.02, 1.16, 0.14, 'improvement'],
    [M.finishSpeed, 170, 160, -10, 'regression'],
    [M.boost, 0.6, 0.75, 0.15, 'informational'],
    [M.finalDrive, 3.4, 3.3, -0.1, 'informational'],
  ] as const)('avalia $label entre %s e %s', (metric, before, after, delta, status) => {
    const result = compareReading(metric, before, after);
    expect(result).toMatchObject({ before, after, state: status });
    expect(result.delta).toBeCloseTo(delta);
    expect(result.absoluteDelta).toBeCloseTo(Math.abs(delta));
    expect(result.percent).toBeCloseTo(delta / before * 100);
  });

  it('normaliza igualdade, ruído e números abaixo da resolução do indicador', () => {
    expect(compareReading(M.power, 200.4, 200.4)).toMatchObject({ state: 'unchanged', delta: 0, percent: 0 });
    expect(compareReading(M.power, 200.4, 200.43)).toMatchObject({ state: 'unchanged', delta: 0 });
    expect(compareMetric(0.1 + 0.2, 0.3, 'higher-is-better')).toMatchObject({ state: 'unchanged', delta: 0 });
    expect(compareReading(M.torque, 280.49, 280.96)).toMatchObject({ state: 'unchanged', delta: 0 });
    expect(compareReading(M.torque, 280.49, 281.01).delta).toBeCloseTo(0.52);
  });

  it('sinaliza valores ausentes, inválidos e porcentagem indefinida', () => {
    for (const value of [null, undefined, Infinity, -Infinity, NaN]) {
      expect(compareReading(M.power, 200, value))
        .toEqual({ before: 200, after: null, delta: null, absoluteDelta: null, percent: null, state: 'informational' });
    }
    expect(compareReading(M.boost, 0, 0.6)).toMatchObject({ percent: null, delta: 0.6, state: 'informational' });
    expect(compareMetric(-Number.MAX_VALUE, Number.MAX_VALUE, 'higher-is-better').delta).toBeNull();
  });

  it('classifica o corte conforme a capacidade segura dos dois projetos', () => {
    expect(compareRevLimit(6500, 6700, true, true).state).toBe('improvement');
    expect(compareRevLimit(6500, 7000, true, false).state).toBe('regression');
    expect(compareRevLimit(7000, 6700, false, true).state).toBe('improvement');
    expect(compareRevLimit(7100, 7000, false, false).state).toBe('informational');
    expect(compareRevLimit(6500, 7000, null, null).state).toBe('informational');
  });

  it('reserva ganho térmico à redução do excesso e nunca premia resfriamento abaixo da referência quente', () => {
    expect(compareThermal(M.coolant, 120, 105, 0.9, 1, 88).state).toBe('improvement');
    expect(compareThermal(M.coolant, 105, 120, 1, 0.9, 88).state).toBe('regression');
    expect(compareThermal(M.coolant, 120, 85, 0.9, 1, 88).state).toBe('regression');
    expect(compareThermal(M.coolant, 155, 150, 0.68, 0.68, 88).state).toBe('improvement');
    expect(compareThermal(M.coolant, 80, 85, 1, 1, 88).state).toBe('informational');
    expect(compareThermal(M.coolant, 98, 94, 1, 1, 88).state).toBe('informational');
    expect(compareReading(M.charge, 81, 70).state).toBe('informational');
  });

  it('formata valores e deltas em pt-BR usando a mesma unidade e precisão', () => {
    expect(formatReading(M.power, 323)).toBe('323,0 cv');
    expect(formatReading(M.power, -1.4, true)).toBe('−1,4 cv');
    expect(formatReading(M.mass, 1342)).toBe('1.342 kg');
    expect(formatReading(M.t402, -0.44, true)).toBe('−0,44 s');
    expect(formatReading(M.torque, 35, true)).toBe('+35 N·m');
    expect(formatReading(M.boost, 0.6)).toBe('0,6 bar');
    expect(formatReading(M.t100, NaN)).toBe('—');
  });
});
