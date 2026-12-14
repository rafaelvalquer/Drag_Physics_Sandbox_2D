import type { InstallPlan } from '../../game/career/tuning/ProjectRequirements';
import type { BuildResult } from '../../game/career/tuning/BuildResolver';
import { familyOf } from '../../game/career/tuning/BuildResolverV2';
import { progressionOf } from '../../game/career/tuning/partProgression';
import { findPart } from '../../game/career/tuning/parts';
import { h } from '../dom';
import type { WorkshopSnapshot } from './WorkshopAdapter';
import { workshopTorqueBand } from './WorkshopComparisonPanel';
import type { CarConfig } from '../../data/schema';
import { friendlyIssue } from './WorkshopCopy';
import { metricOutcome } from './WorkshopMetricView';
import { compareBuildRevLimit, compareReading, formatReading, workshopThermalBench,
  WORKSHOP_METRICS as M, type MetricComparison, type MetricDefinition } from './WorkshopMetrics';

export const workshopCredits = (n: number): string => `${n.toLocaleString('pt-BR')} CR`;
const number = (n: number, decimals = 0): string => n.toLocaleString('pt-BR', { maximumFractionDigits: decimals });
const metric = (name: string, value: string): HTMLElement => h('div', { class: 'ws-metric' }, h('small', {}, name), h('b', {}, value));

function stageLabel(s: WorkshopSnapshot): string {
  if (!s.installedParts.length) return 'Original';
  const family = familyOf(s.baseCar);
  const tier = s.installedParts.reduce((top, id) => {
    const part = findPart(id);
    return Math.max(top, part ? progressionOf(part, family, s.baseCar.id)?.tier ?? 0 : 0);
  }, 0);
  return tier ? `Stage ${tier}` : 'Preparado';
}

export function paintWorkshopHeader(root: HTMLElement, s: WorkshopSnapshot, turbo: boolean): void {
  root.replaceChildren(
    h('div', { class: 'uw-title' }, h('h2', {}, s.nickname), h('small', {}, s.nickname !== s.baseCar.name ? s.baseCar.name : ''),
      h('span', { class: 'uw-stage-label' }, `${stageLabel(s)} · ${turbo ? 'Turbo' : 'Aspirado'}`)),
    h('div', { class: 'uw-header-numbers' }, metric('Saldo', workshopCredits(s.credits)), ...(s.progression.mode === 'career'
      ? [metric('Capítulo', String(s.progression.chapter)), metric('Reputação', number(s.progression.reputation))]
      : [metric('RP', number(s.progression.rp)), metric('PP do veículo', number(s.progression.ppBalance))])),
  );
}

export function paintWorkshopPerformance(root: HTMLElement, before: BuildResult, hypothetical: BuildResult, slot = '', base?: CarConfig): void {
  const reason = (errors: string[]) => h('p', { class: 'uw-performance-reason', 'data-testid': 'ws-performance-reason' },
    errors.map((error) => friendlyIssue(error).friendly).join(' · '));
  if (!before.ok) { root.replaceChildren(reason(before.errors)); return; }
  const after = hypothetical.ok ? hypothetical : null;
  const c = after?.car;
  const items: HTMLElement[] = [];
  function add(m: MetricDefinition, cmp: MetricComparison, label = m.label) {
    items.push(h('div', { class: 'ws-metric uw-metric-comparison', 'data-metric': m.label },
      h('small', {}, label),
      h('div', { class: 'wv-metric-line' }, h('span', { class: 'wv-metric-before' }, formatReading(m, cmp.before)),
        h('span', { 'aria-hidden': 'true', class: 'wv-metric-arrow' }, '→'), metricOutcome(m, cmp))));
  }
  const values = (m: MetricDefinition, a?: number, b?: number, label?: string) => add(m, compareReading(m, a, b), label);
  values(M.power, before.peakPowerCv, after?.peakPowerCv);
  values(M.torque, before.peakTorqueNm, after?.peakTorqueNm);
  values(M.mass, before.car.massKg, c?.massKg, 'Peso');
  if (c?.engine.turbo || before.car.engine.turbo)
    values(M.boost, before.car.engine.turbo?.maxBoostBar ?? 0, c ? c.engine.turbo?.maxBoostBar ?? 0 : undefined);
  if (slot.startsWith('turbo') && c?.engine.turbo && before.car.engine.turbo)
    values(M.spool, before.car.engine.turbo.spoolTimeS * 1000, c.engine.turbo.spoolTimeS * 1000, 'Enchimento');
  if (slot.startsWith('tires')) {
    values(M.grip, before.car.tires.muPeak, c?.tires.muPeak, 'Aderência');
    const compound = { stock: 'Original', sport: 'Esportivo', semiSlick: 'Semi-slick', slick: 'Slick' };
    if (c) items.push(metric('Composto', compound[c.visual.mods?.tyre ?? 'stock']));
  }
  if (['clutch', 'differential', 'gearbox', 'transmission-gearbox', 'awd'].includes(slot)) {
    values(M.clutch, before.car.transmission.clutch.maxTorqueNm, c?.transmission.clutch.maxTorqueNm, 'Capacidade');
    values(M.finalDrive, before.car.transmission.finalDrive, c?.transmission.finalDrive);
    if (before.car.transmission.powershift && c?.transmission.powershift)
      values(M.shift, before.car.transmission.powershift.torquePhaseS * 1000, c.transmission.powershift.torquePhaseS * 1000);
  }
  if (slot === 'camshaft' || slot.startsWith('engine-') || slot === 'cylinder-head' || slot === 'pistons' ||
      (c && before.car.engine.revLimitRpm !== c.engine.revLimitRpm)) {
    add(M.rev, compareBuildRevLimit(base, before, after));
    if (after) {
      const [lo, hi] = workshopTorqueBand(after);
      items.push(metric('Faixa útil', `${number(lo)}–${number(hi)} rpm`));
    }
  }
  if (slot.includes('intercooler') && before.chargeTemperatureAtTargetK !== undefined && after?.chargeTemperatureAtTargetK !== undefined)
    values(M.charge, before.chargeTemperatureAtTargetK - 273.15, after.chargeTemperatureAtTargetK - 273.15, 'Temp. calculada da carga');
  const thermal = workshopThermalBench(before, after, slot);
  if (thermal) add(thermal.definition, thermal.comparison);
  if (!hypothetical.ok) items.push(reason(hypothetical.errors));
  root.replaceChildren(...items);
}

export function showWorkshopConfirmation(title: string, lines: HTMLElement[], confirm: () => void, bundle = false): HTMLDialogElement {
  const modal = h('dialog', { class: 'uw-dialog', 'aria-label': title, 'data-testid': bundle ? 'ws-bundle-modal' : 'ws-confirm-modal' });
  const close = () => modal.close();
  modal.append(h('h3', {}, title), ...lines, h('div', { class: 'row' },
    h('button', { type: 'button', autofocus: true, 'data-testid': bundle ? 'ws-bundle-cancel' : 'ws-confirm-cancel', onclick: close }, 'Cancelar'),
    h('button', { type: 'button', class: 'primary', 'data-testid': bundle ? 'ws-bundle-confirm' : 'ws-confirm-accept',
      onclick: () => { close(); confirm(); } }, 'Confirmar')));
  modal.addEventListener('close', () => modal.remove(), { once: true });
  modal.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  });
  document.body.append(modal);
  modal.showModal();
  return modal;
}

export function showBundleConfirmation(plan: InstallPlan, credits: number, accept: () => void): HTMLDialogElement {
  return showWorkshopConfirmation('Instalar com requisitos', [
    h('ul', {}, ...plan.steps.map((step) => h('li', {}, step.name, ' · ', step.source === 'stock' ? 'do estoque' : workshopCredits(step.price)))),
    h('p', {}, `Total ${workshopCredits(plan.cost)} · Saldo após a instalação ${workshopCredits(credits - plan.cost)}`),
  ], accept, true);
}
