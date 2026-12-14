import type { CarConfig } from '../../data/schema';
import { findCareerTrack } from '../../data/tracks/career';
import { runAccelerationTest } from '../../game/race/accelerationTest';
import { unavailableEstimate, type WorkshopEstimate as Estimate } from './WorkshopMetrics';

globalThis.addEventListener('message', ({ data }: MessageEvent<{ key: string; car: CarConfig }[]>) => {
  const track = findCareerTrack('avenida-norte');
  const results = data.map(({ key, car }): [string, Estimate] => {
    try {
      const run = runAccelerationTest(car, track, { speedsKmh: [100, 200], distancesM: [201, 402, 1000], maxS: 45 });
      const t100 = run.speedTimes.get(100) ?? null;
      const t200 = run.speedTimes.get(200) ?? null;
      return [key, {
        t100,
        t100to200: t100 !== null && t200 !== null ? t200 - t100 : null,
        t201: run.distanceTimes.get(201) ?? null,
        t402: run.distanceTimes.get(402) ?? null,
        t1000: run.distanceTimes.get(1000) ?? null,
        finishSpeed: run.distanceSpeedsKmh.get(402) ?? null,
        topSpeed: run.topSpeedKmh > 0 && !run.engineFailed ? run.topSpeedKmh : null,
      }];
    } catch {
      return [key, unavailableEstimate];
    }
  });
  postMessage(results);
});
