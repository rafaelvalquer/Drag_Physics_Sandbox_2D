import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { CHANNEL_COUNT, CH, carToAcousticConfig } from '../src/audio/dsp/AcousticConfig';
import { VehicleAcoustics } from '../src/audio/dsp/VehicleAcoustics';
import { TURBO_DRIVE_PHASES } from '../src/audio/analysis/turboPhysics';
import { referenceTurboBuilds } from '../src/audio/analysis/turboBuilds';
import { TRACKS } from '../src/data/tracks/index';
import { VehicleSimulation } from '../src/physics/vehicle/VehicleSimulation';

const rate = 48000;
const physicsHz = 120;
const framesPerBlock = rate / physicsHz;
const ids = ['bmw-320i-f30-2014', 'nissan-gtr-r35-2015'];
const builds = referenceTurboBuilds(ids).filter((build) => build.label === 'stock');
if (builds.length !== 2) throw new Error('Esperados os dois carros originais');
const samples = builds.map((build) => {
  const sim = new VehicleSimulation(build.car, TRACKS[0]!);
  const frames: Float64Array[] = [];
  for (const phase of [{ name: 'warm-up', seconds: 1.5, pedal: 0 }, ...TURBO_DRIVE_PHASES]) {
    if (phase.engage && sim.gear === 0) sim.requestShift(1);
    for (let step = 0; step < Math.round(phase.seconds * physicsHz); step++) {
      sim.controls.pedal = phase.pedal;
      if (phase.autoShift && !sim.shift.active && sim.clutchCtl.mode === 'LOCKED' &&
          sim.engine.rpm > build.car.engine.revLimitRpm - 250 && sim.gear < build.car.transmission.gearRatios.length) sim.requestShift(1);
      sim.step(1 / physicsHz);
      frames.push(sim.audioFrame.slice());
    }
  }
  return frames;
});
const audioSeconds = samples[0]!.length / physicsHz;
const rows = [];
for (const quality of ['high', 'low'] as const) for (const model of ['v2', 'hybrid'] as const) {
  const costs = [];
  let nonFinite = 0;
  let turboPeak = 0;
  for (let repeat = 0; repeat < 4; repeat++) {
    const voices = builds.map((build, i) => new VehicleAcoustics(rate, {
      ...carToAcousticConfig(build.car, quality, i + 1), turboModel: model,
    }));
    const outputs = voices.map(() => Array.from({ length: CHANNEL_COUNT }, () => new Float32Array(framesPerBlock)));
    let voiceMs = 0;
    for (let i = 0; i < samples[0]!.length; i++) {
      const start = performance.now();
      for (let lane = 0; lane < voices.length; lane++) {
        voices[lane]!.pushFrame(samples[lane]![i]!);
        voices[lane]!.render(outputs[lane]!, framesPerBlock);
      }
      voiceMs += performance.now() - start;
      for (const output of outputs) {
        for (const channel of output) for (const sample of channel) if (!Number.isFinite(sample)) nonFinite++;
        for (const sample of output[CH.turbo]!) turboPeak = Math.max(turboPeak, Math.abs(sample));
      }
    }
    if (repeat > 0) costs.push(voiceMs / audioSeconds);
  }
  costs.sort((a, b) => a - b);
  rows.push({ quality, model, voiceMsPerAudioSecond: costs[1], measurements: costs, nonFinite, turboPeak });
}
const output = process.argv[2] ?? 'dist-assets/pair-48000.json';
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify({ builds: builds.map((build) => build.id), rate, audioSeconds, rows }, null, 2) + '\n');
if (rows.some((row) => row.nonFinite > 0 || row.turboPeak >= 1)) throw new Error('Falha no par de vozes');
console.log(rows.map((row) => `${row.quality}/${row.model}: ${row.voiceMsPerAudioSecond!.toFixed(1)} ms/s`).join('\n'));
