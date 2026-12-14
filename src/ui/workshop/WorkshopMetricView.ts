import { h } from '../dom';
import { formatReading, type MetricComparison, type MetricDefinition } from './WorkshopMetrics';

const states = {
  improvement: 'Melhora',
  regression: 'Piora',
  unchanged: 'Sem alteração',
  informational: 'Informativo',
};

/** Numeric direction and the evaluation are independently readable. */
export function metricOutcome(definition: MetricDefinition, comparison: MetricComparison, text?: string): HTMLElement {
  const { after, delta, state } = comparison;
  const symbol = delta === null ? '' : state === 'informational' ? 'ⓘ' : delta > 0 ? '▲' : delta < 0 ? '▼' : '–';
  const status = states[state];
  const testId = state === 'improvement' ? 'delta-up' : state === 'regression' ? 'delta-down' : `delta-${state}`;
  return h('span', { class: 'wv-metric-outcome', 'data-state': state },
    h('span', { class: 'wv-metric-final' }, text ?? formatReading(definition, after)),
    delta !== null ? h('span', { class: 'wv-metric-delta', 'data-testid': testId, title: status },
      h('span', { 'aria-hidden': 'true' }, `${symbol} `), formatReading(definition, delta, true),
      h('span', { class: 'wv-metric-status' }, ` · ${status}`)) : '',
  );
}
