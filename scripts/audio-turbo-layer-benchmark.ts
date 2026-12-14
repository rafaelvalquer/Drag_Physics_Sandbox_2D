import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHistogram } from 'node:perf_hooks';
import { CH, carToAcousticConfig } from '../src/audio/dsp/AcousticConfig';
import { referenceTurboBuilds } from '../src/audio/analysis/turboBuilds';
import { renderTurboScenario, turboMetrics } from '../src/audio/analysis/turboLab';

const builds = referenceTurboBuilds(['vw-gol-gts-1988', 'bmw-320i-f30-2014', 'nissan-gtr-r35-2015']);
const chosen = ['vw-gol-gts-1988/preset:vw-gol-ap-turbo-sandbox', 'bmw-320i-f30-2014/stock', 'nissan-gtr-r35-2015/stock'];
const rate = 48000;
const rows = [];
for (const id of chosen) for (const quality of ['high', 'low'] as const) {
  const build = builds.find((variant) => variant.id === id);
  if (!build) throw new Error(`Build de referência ausente: ${id}`);
  const acoustic = { ...carToAcousticConfig(build.car), quality, turboModel: 'hybrid' as const };
  const layers: Record<string, ReturnType<typeof createHistogram>> = {};
  function sample<Args extends unknown[], T>(name: string, layer: { process(...args: Args): T }) {
    const baseline = layer.process.bind(layer);
    const histogram = createHistogram();
    let counter = 0;
    layer.process = (...args) => {
      if ((++counter & 63) !== 0) return baseline(...args);
      const start = process.hrtime.bigint();
      const value = baseline(...args);
      const elapsed = process.hrtime.bigint() - start;
      histogram.record(elapsed > 0n ? elapsed : 1n);
      return value;
    };
    layers[name] = histogram;
  }
  for (const scenario of ['steady', 'spool-sweep', 'gear-shift', 'tip-out', 'twin', 'idle', 'engine-off'] as const) {
    let wrapped = false;
    const original = renderTurboScenario(acoustic, rate, scenario);
    const observed = renderTurboScenario(acoustic, rate, scenario, {
      tap: (aux) => {
        const x = aux.turbo;
        if (!x || wrapped) return;
        wrapped = true;
        sample('rotor A', x.rotorA);
        if (x.rotorB) sample('rotor B', x.rotorB);
        sample('whoosh', x.whoosh);
        sample('blow-off', x.bov);
        sample('flutter', x.flutter);
        sample('wastegate', x.wastegate);
        sample('dutos', x.duct);
      },
    });
    const stream = observed.ch[CH.turbo]!;
    if (!wrapped || !stream.every((value, i) => value === original.ch[CH.turbo]![i])) {
      throw new Error(`O medidor alterou o sinal: ${id}, ${quality}, ${scenario}`);
    }
    const timing = Object.fromEntries(Object.entries(layers).map(([name, h]) => [name, {
      samples: h.count, medianNs: h.percentile(50), p95Ns: h.percentile(95),
    }]));
    rows.push({ id, quality, rate, scenario, ...turboMetrics(stream, rate), timing });
  }
}
const output = process.argv[2] ?? 'dist-assets/layers-48000.json';
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(rows, null, 2) + '\n');
console.log(`${rows.length} renderizações comparadas à saída sem instrumentação.`);
