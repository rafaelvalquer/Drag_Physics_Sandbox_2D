import { findCampaignCar } from '../../data/cars/campaign';
import type { CarConfig } from '../../data/schema';
import type { BuildResult } from '../../game/career/tuning/BuildResolver';
import { compareTorqueBands } from '../../game/career/tuning/breathingModel';
import { factoryFuelSupply } from '../../game/career/tuning/fuelDelivery';
import { clear, h } from '../dom';
import { COMPARE_FRIENDLY, L, friendlyIssue } from './WorkshopCopy';
import { metricOutcome } from './WorkshopMetricView';
import { compareBuildRevLimit, compareReading, formatReading, unavailableEstimate, workshopThermalBench,
  WORKSHOP_METRICS as M, type MetricComparison, type MetricDefinition, type WorkshopEstimate as Estimate } from './WorkshopMetrics';

type Ok = Extract<BuildResult, { ok: true }>;

const estimates = new Map<string, Estimate>();
export const peekEstimate = (b: BuildResult): Estimate | null => (b.ok ? estimates.get(b.key) ?? null : null);
const ESTIMATE_KEYS = ['t100', 't100to200', 't201', 't402', 'finishSpeed', 'topSpeed', 't1000'] as const;

type Better = 'higher' | 'lower' | 'neutral';
export interface CmpRow {
  key: string;
  label: string;
  /** Technical label (advanced list). */
  technical: string;
  before: string;
  after: string;
  definition?: MetricDefinition;
  comparison?: MetricComparison;
  /** Numeric values (null when the row is not numeric). */
  a: number | null;
  b: number | null;
  /** 'calculated' = from the physics model, 'estimate' = simulated run. */
  source: 'calculated' | 'estimate';
}

function reading(definition: MetricDefinition, comparison: MetricComparison, source: CmpRow['source'] = 'calculated', pending = [false, false]): CmpRow {
  const { label } = definition;
  return { key: label, label: COMPARE_FRIENDLY[label] ?? label, technical: label, definition, comparison,
    before: pending[0] ? '…' : formatReading(definition, comparison.before),
    after: pending[1] ? '…' : formatReading(definition, comparison.after), a: comparison.before, b: comparison.after, source };
}

function estimateRows(eb: Estimate | null, ea: Estimate | null): CmpRow[] {
  return ESTIMATE_KEYS.map((key) => reading(M[key], compareReading(M[key], eb?.[key], ea?.[key]), 'estimate', [!eb, !ea]));
}

export const workshopTorqueBand = (x: Ok): [number, number] => {
  const c = x.car.engine.torqueCurve;
  const peak = Math.max(...c.torqueNm);
  const r = c.rpm.filter((_, i) => c.torqueNm[i]! >= peak * 0.9);
  return [r[0]!, r[r.length - 1]!];
};

/**
 * Rows of the before/after comparison. `summary` is what the player reads first (friendly names,
 * real numbers); `advanced` keeps the technical rows of the classic workshop verbatim.
 */
export function comparisonRows(before: Ok, after: Ok, eb: Estimate | null, ea: Estimate | null, slot?: string,
  base = findCampaignCar(before.car.id)): { summary: CmpRow[]; advanced: CmpRow[] } {
  const values = (m: MetricDefinition, a: number | null | undefined, b: number | null | undefined) => reading(m, compareReading(m, a, b));
  const rpm = (n: number): string => n.toLocaleString('pt-BR');
  const t0 = before.car.transmission;
  const t1 = after.car.transmission;
  const turbo0 = before.car.engine.turbo;
  const turbo1 = after.car.engine.turbo;
  const fuel0 = before.car.engine.fueling;
  const fuel1 = after.car.engine.fueling;
  const fuelBase = fuel0 || fuel1 ? findCampaignCar(before.car.id) : undefined;
  const originalFuelRate = fuelBase ? factoryFuelSupply(fuelBase.engine).maxFuelKgS : undefined;
  const changed = (m: MetricDefinition, a?: number, b?: number): CmpRow | null => {
    const cmp = compareReading(m, a, b);
    return cmp.delta === null || cmp.delta === 0 ? null : reading(m, cmp);
  };
  const technical = (label: string, unit: string, precision: number, better: Better): MetricDefinition =>
    ({ label, unit, precision, direction: better === 'neutral' ? 'informational' : better === 'higher' ? 'higher-is-better' : 'lower-is-better' });
  const scaled = (value: number | undefined, factor: number) => value === undefined ? undefined : value * factor;
  const celsius = (value: number | undefined) => value === undefined ? undefined : value - 273.15;
  const estimated = estimateRows(eb, ea);
  const lo = workshopTorqueBand(before);
  const lo2 = workshopTorqueBand(after);
  const bandRows = compareTorqueBands(before.car.engine, after.car.engine)
    .filter(({ beforeNm, afterNm }) => Math.abs(afterNm - beforeNm) >= 0.1)
    .map(({ fromRpm, toRpm, beforeNm, afterNm }) => values({ ...M.torque, label: `Torque médio, ${rpm(fromRpm)}–${rpm(toRpm)} rpm` }, beforeNm, afterNm));
  const power = values(M.power, before.peakPowerCv, after.peakPowerCv);
  const nm = values(M.torque, before.peakTorqueNm, after.peakTorqueNm);
  const mass = values(M.mass, before.car.massKg, after.car.massKg);
  const grip = values(M.grip, before.car.tires.muPeak, after.car.tires.muPeak);
  const boost = turbo0 || turbo1 ? values(M.boost, turbo0?.maxBoostBar ?? 0, turbo1?.maxBoostBar ?? 0) : null;
  const spool = changed(M.spool, scaled(turbo0?.spoolTimeS, 1000), scaled(turbo1?.spoolTimeS, 1000));
  const rev = reading(M.rev, compareBuildRevLimit(base, before, after));
  const thermal = workshopThermalBench(before, after, slot ?? '');
  const context = [spool, boost, grip.comparison?.delta ? grip : null, rev.comparison?.delta ? rev : null,
    thermal ? reading(thermal.definition, thermal.comparison) : null].filter((r): r is CmpRow => !!r);
  const summary: CmpRow[] = [power, nm, mass, ...context, ...estimated];
  const advanced: CmpRow[] = [
    power,
    nm,
    ...bandRows,
    { key: 'band', label: 'Faixa útil (90 % do torque)', technical: 'Faixa útil (90 % do torque)',
      before: `${rpm(lo[0])}–${rpm(lo[1])} rpm`, after: `${rpm(lo2[0])}–${rpm(lo2[1])} rpm`, a: null, b: null, source: 'calculated' },
    values({ ...M.clutch, label: t0.powershift ? 'Capacidade do câmbio' : M.clutch.label }, t0.clutch.maxTorqueNm, t1.clutch.maxTorqueNm),
    ...[
      changed(technical('Capacidade dos internos', 'N·m', 0, 'higher'), before.internalTorqueLimitNm, after.internalTorqueLimitNm),
      changed(technical('Taxa de compressão', ':1', 2, 'neutral'), before.car.engine.compressionRatio, after.car.engine.compressionRatio),
      changed(technical('Rotação de largada', 'rpm', 0, 'neutral'), t0.clutch.launchRpm, t1.clutch.launchRpm),
      spool,
      changed(M.charge, celsius(before.chargeTemperatureAtTargetK), celsius(after.chargeTemperatureAtTargetK)),
      changed(technical('Pressão sem atraso por detonação', 'bar', 2, 'neutral'), before.knockFreeBoostBar, after.knockFreeBoostBar),
      changed(M.shift, scaled(t0.powershift?.torquePhaseS, 1000), scaled(t1.powershift?.torquePhaseS, 1000)),
      changed(technical('Travamento do conversor', 'N·m', 0, 'higher'), t0.torqueConverter?.lockup.maxTorqueNm, t1.torqueConverter?.lockup.maxTorqueNm),
      changed(technical('Acoplamento central AWD', 'N·m', 0, 'higher'), before.car.awd?.centerCouplingNm, after.car.awd?.centerCouplingNm),
      changed(technical('Eficiência da transmissão', '%', 1, 'higher'), scaled(t0.efficiency, 100), scaled(t1.efficiency, 100)),
      changed(technical('Vazão de combustível', 'g/s', 1, 'higher'), scaled(fuel0?.maxFuelKgS ?? originalFuelRate, 1000), scaled(fuel1?.maxFuelKgS ?? originalFuelRate, 1000)),
      rev,
      mass.comparison?.delta ? mass : null,
    ].filter((r): r is CmpRow => r !== null),
    grip,
    values(M.finalDrive, t0.finalDrive, t1.finalDrive),
    ...estimated,
  ];
  return { summary, advanced };
}

/** Pros and cons of a change, built only from the real before/after numbers (nothing is invented). */
export function prosAndCons(before: Ok, after: Ok): { pros: string[]; cons: string[] } {
  const pros: string[] = [];
  const cons: string[] = [];
  const add = (m: MetricDefinition, a: number, b: number, up: string, down: string, numeric = true): void => {
    const comparison = compareReading(m, a, b);
    const suffix = numeric ? `: ${formatReading(m, comparison.delta, true)}` : '';
    if (comparison.state === 'improvement') pros.push(up + suffix);
    else if (comparison.state === 'regression') cons.push(down + suffix);
  };
  add(M.power, before.peakPowerCv, after.peakPowerCv, 'Mais potência', 'Menos potência');
  add(M.torque, before.peakTorqueNm, after.peakTorqueNm, 'Mais força do motor', 'Menos força do motor');
  add(M.mass, before.car.massKg, after.car.massKg, 'Mais leve', 'Mais pesado');
  add(M.grip, before.car.tires.muPeak, after.car.tires.muPeak, 'Mais aderência', 'Menos aderência');
  const s0 = before.car.engine.turbo?.spoolTimeS;
  const s1 = after.car.engine.turbo?.spoolTimeS;
  if (s0 !== undefined && s1 !== undefined) add(M.spool, s0 * 1000, s1 * 1000, 'A turbina responde mais rápido', 'A turbina demora mais para responder', false);
  add(M.clutch, before.car.transmission.clutch.maxTorqueNm, after.car.transmission.clutch.maxTorqueNm,
    'Embreagem aguenta mais força', 'Embreagem aguenta menos força', false);
  return { pros, cons };
}

export interface ComparisonView {
  root: HTMLElement;
  render(before: BuildResult, after: BuildResult, afterLabel: string, opts?: ComparisonOptions): void;
  dispose(): void;
  cancel(): void;
}

interface ComparisonOptions { removing?: boolean; slot?: string; base?: CarConfig }

/** The comparison block (testid `ws-compare`): friendly summary + collapsible advanced details. */
export function buildComparison(): ComparisonView {
  const host = h('div', { class: 'ws-compare wv-compare', 'data-testid': 'ws-compare' });
  let worker: Worker | undefined;
  let disposed = false;
  let openAdvanced = false;
  const cancel = () => {
    worker?.terminate();
    worker = undefined;
  };
  const cells = (r: CmpRow): HTMLElement[] => [
    h('td', {}, r.before), h('td', {}, r.definition && r.comparison ? metricOutcome(r.definition, r.comparison, r.after) : r.after),
  ];
  const table = (rows: CmpRow[], afterLabel: string, technical: boolean): HTMLElement =>
    h('table', { class: 'results wv-table' },
      h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, L.versionNow), h('th', {}, afterLabel))),
      h('tbody', {}, rows.map((r) => h('tr', { 'data-source': r.source, 'data-metric': r.key },
        h('td', {}, technical ? r.technical : r.label), cells(r)))));
  const paint = (before: BuildResult, after: BuildResult, afterLabel: string, opts: ComparisonOptions): void => {
    clear(host);
    if (!before.ok || !after.ok) {
      const errors = !before.ok ? before.errors : !after.ok ? after.errors : [];
      const f = errors.map(friendlyIssue);
      host.append(
        h('div', { class: 'error wv-error', 'data-testid': 'ws-incompatible' },
          opts.removing ? 'Não dá para remover esta peça: outras peças dependem dela.' : L.needsAdjust + '.',
          h('ul', {}, f.map((x) => h('li', {}, x.friendly))),
          h('details', {}, h('summary', {}, L.technical), h('p', {}, `${opts.removing ? '' : 'Incompatível: '}${errors.join('; ')}`))),
      );
      return;
    }
    const eb = peekEstimate(before);
    const ea = peekEstimate(after);
    const { summary, advanced } = comparisonRows(before, after, eb, ea, opts.slot, opts.base);
    const details = h('details', { class: 'wv-advanced', 'data-testid': 'ws-advanced', open: openAdvanced }, h('summary', {}, L.advanced), table(advanced, afterLabel, true)) as HTMLDetailsElement;
    details.addEventListener('toggle', () => {
      openAdvanced = details.open;
    });
    host.append(
      h('div', { class: 'wv-sumtable' }, table(summary, afterLabel, false)),
      details,
      h('div', { class: 'hint wv-note' }, L.estimateNote),
    );
    if (!eb || !ea) {
      const subjects = [...new Map([before, after].filter((p) => !estimates.has(p.key)).map((p) => [p.key, { key: p.key, car: p.car }])).values()];
      const finish = (values: [string, Estimate][]) => {
        if (estimates.size > 200) estimates.clear();
        if (eb) estimates.set(before.key, eb);
        if (ea) estimates.set(after.key, ea);
        for (const [key, value] of values) estimates.set(key, value);
        if (!disposed && host.isConnected) {
          for (const row of estimateRows(peekEstimate(before), peekEstimate(after))) {
            for (const tr of host.querySelectorAll<HTMLTableRowElement>(`tr[data-metric="${CSS.escape(row.key)}"]`)) {
              tr.cells[1]?.remove();
              tr.cells[1]?.remove();
              tr.append(...cells(row));
            }
          }
        }
      };
      const fail = () => finish(subjects.map(({ key }) => [key, unavailableEstimate]));
      try {
        const job = worker = new Worker(new URL('./WorkshopEstimateWorker.ts', import.meta.url), { type: 'module' });
        job.onmessage = (event: MessageEvent<[string, Estimate][]>) => {
          if (job !== worker) return;
          cancel();
          finish(event.data);
        };
        job.onerror = () => {
          if (job !== worker) return;
          cancel();
          fail();
        };
        job.postMessage(subjects);
      } catch {
        cancel();
        fail();
      }
    }
  };
  return {
    root: host,
    render(before, after, afterLabel, opts = {}) {
      cancel();
      paint(before, after, afterLabel, opts);
    },
    cancel,
    dispose() {
      disposed = true;
      cancel();
    },
  };
}
