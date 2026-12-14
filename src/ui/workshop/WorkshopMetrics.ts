import type { CarConfig } from '../../data/schema';
import { reliabilityLevel } from '../../game/career/tuning/EngineReliability';
import { failureSpecFor } from '../../game/career/tuning/TuningCapabilities';
import { EngineThermalModel } from '../../physics/engine/EngineThermalModel';
import type { BuildResult } from '../../game/career/tuning/BuildResolver';

export type MetricDirection = 'higher-is-better' | 'lower-is-better' | 'informational';
export type MetricState = 'improvement' | 'regression' | 'unchanged' | 'informational';
type Reading = number | null | undefined;
type Build = Extract<BuildResult, { ok: true }>;

export interface MetricComparison {
  before: number | null;
  after: number | null;
  delta: number | null;
  absoluteDelta: number | null;
  percent: number | null;
  state: MetricState;
}

const valid = (n: Reading): n is number => typeof n === 'number' && Number.isFinite(n);
export function compareMetric(a: Reading, b: Reading, direction: MetricDirection, epsilon = 0): MetricComparison {
  const before = valid(a) ? a : null;
  const after = valid(b) ? b : null;
  const missing: MetricComparison = { before, after, delta: null, absoluteDelta: null, percent: null, state: 'informational' };
  if (before === null || after === null) return missing;
  const difference = after - before;
  if (!Number.isFinite(difference)) return missing;
  const noise = Number.EPSILON * Math.max(1, Math.abs(before), Math.abs(after));
  const delta = Math.abs(difference) < epsilon || Math.abs(difference) <= noise ? 0 : difference;
  const percent = before ? (delta / Math.abs(before)) * 100 : null;
  const state = delta === 0 ? 'unchanged' : direction === 'informational' ? 'informational'
    : (delta > 0) === (direction === 'higher-is-better') ? 'improvement' : 'regression';
  return { before, after, delta, absoluteDelta: Math.abs(delta), percent: valid(percent) ? percent : null, state };
}

export interface MetricDefinition {
  label: string;
  unit: string;
  precision: number;
  direction: MetricDirection;
}

export interface WorkshopEstimate {
  t100: number | null;
  t100to200: number | null;
  t201: number | null;
  t402: number | null;
  t1000: number | null;
  finishSpeed: number | null;
  topSpeed: number | null;
}

export const unavailableEstimate: WorkshopEstimate = {
  t100: null, t100to200: null, t201: null, t402: null, t1000: null, finishSpeed: null, topSpeed: null,
};

const metric = (label: string, unit: string, precision: number, direction: MetricDirection): MetricDefinition =>
  ({ label, unit, precision, direction });
const higher = 'higher-is-better';
const lower = 'lower-is-better';
const info = 'informational';
export const WORKSHOP_METRICS = {
  power: metric('Potência', 'cv', 1, higher),
  torque: metric('Torque', 'N·m', 0, higher),
  mass: metric('Massa', 'kg', 0, lower),
  grip: metric('Aderência (μ pico)', '', 2, higher),
  boost: metric('Pressão máxima', 'bar', 2, info),
  spool: metric('Constante de enchimento do turbo', 'ms', 1, lower),
  rev: metric('Corte', 'rpm', 0, info),
  charge: metric('Temperatura da carga na pressão-alvo', '°C', 1, info),
  coolant: metric('Temperatura do líquido sob carga', '°C', 1, info),
  oil: metric('Temperatura do óleo sob carga', '°C', 1, info),
  t100: metric('0–100 km/h (estimativa)', 's', 2, lower),
  t100to200: metric('100–200 km/h (estimativa)', 's', 2, lower),
  t201: metric('201 m (estimativa)', 's', 2, lower),
  t402: metric('402 m (estimativa)', 's', 2, lower),
  t1000: metric('1 km (estimativa)', 's', 2, lower),
  finishSpeed: metric('Velocidade final em 402 m (estimativa)', 'km/h', 1, higher),
  topSpeed: metric('Velocidade máxima em 45 s (estimativa)', 'km/h', 1, higher),
  clutch: metric('Embreagem', 'N·m', 0, higher),
  shift: metric('Fase de torque da troca', 'ms', 1, lower),
  finalDrive: metric('Relação final', '', 3, info),
} as const;

export const compareReading = (m: MetricDefinition, a: Reading, b: Reading): MetricComparison =>
  compareMetric(a, b, m.direction, 0.5 * 10 ** -m.precision);

export function formatReading(m: MetricDefinition, value: Reading, signed = false): string {
  if (!valid(value)) return '—';
  const number = Math.abs(value).toLocaleString('pt-BR', {
    minimumFractionDigits: m.unit === 'bar' && value !== 0 ? 1 : m.unit === 'bar' ? 0 : m.precision,
    maximumFractionDigits: m.precision,
  });
  return `${value < 0 ? '−' : signed && value > 0 ? '+' : ''}${number}${m.unit && m.unit !== ':1' ? ' ' : ''}${m.unit}`;
}

export function compareRevLimit(a: Reading, b: Reading, beforeSafe: boolean | null, afterSafe: boolean | null): MetricComparison {
  const result = compareReading(WORKSHOP_METRICS.rev, a, b);
  if (result.delta === null || result.delta === 0 || beforeSafe === null || afterSafe === null) return result;
  const state = afterSafe ? (!beforeSafe || result.delta > 0 ? 'improvement' : 'informational')
    : beforeSafe || result.delta > 0 ? 'regression' : 'informational';
  return { ...result, state };
}

export function compareBuildRevLimit(base: CarConfig | undefined, before: Build, after: Build | null): MetricComparison {
  const safe = (build: Build): boolean | null => {
    const spec = base && failureSpecFor(base, build.parts.map((part) => part.id), build.version);
    const cut = build.car.engine.revLimitRpm;
    return spec ? cut <= spec.maxSafeRpm && reliabilityLevel(spec, cut) === 'safe' : null;
  };
  return compareRevLimit(before.car.engine.revLimitRpm, after?.car.engine.revLimitRpm, safe(before), after ? safe(after) : null);
}

export function compareThermal(
  m: MetricDefinition, a: number, b: number, beforeDerate: number, afterDerate: number, warmFloor: number,
): MetricComparison {
  const result = compareReading(m, a, b);
  if (!result.delta) return result;
  if ((result.delta < 0 && b < warmFloor) || (result.delta > 0 && afterDerate < 1 - 1e-6))
    return { ...result, state: 'regression' };
  if (result.delta < 0 && beforeDerate < 1 - 1e-6) return { ...result, state: 'improvement' };
  return result;
}

/** Equal load, ambient and airflow, using the same thermal model as the driving simulation. */
export function workshopThermalBench(before: Build, after: Build | null, slot: string) {
  if (!after || !['cooling-radiator', 'cooling-oil', 'cooling-fan'].includes(slot)) return null;
  const oil = slot === 'cooling-oil';
  const speedMps = slot === 'cooling-fan' ? 0 : 20;
  const powerW = before.car.engine.ratedPowerCv * 735.5 * 1.15;
  const bench = (car: CarConfig) => {
    const model = new EngineThermalModel(car.engine);
    const warm = new EngineThermalModel(car.engine);
    for (let second = 0; second < 100; second++) model.step(1, powerW, 30, speedMps);
    // Read the existing thermal protection curve for the selected circuit in isolation.
    if (oil) warm.oilC = model.oilC;
    else warm.coolantC = model.coolantC;
    return { temperature: oil ? model.oilC : model.coolantC, protection: warm.torqueFraction };
  };
  const a = bench(before.car);
  const b = bench(after.car);
  const warm = new EngineThermalModel(after.car.engine);
  const definition = oil ? WORKSHOP_METRICS.oil : WORKSHOP_METRICS.coolant;
  return {
    definition,
    comparison: compareThermal(definition, a.temperature, b.temperature, a.protection, b.protection, oil ? warm.oilC : warm.coolantC),
  };
}
