import { describe, expect, it } from 'vitest';
import { findCampaignCar } from '../../../src/data/cars/campaign';
import { TRACKS } from '../../../src/data/tracks/index';
import { resolveBuild } from '../../../src/game/career/tuning/BuildResolver';
import { applyFactoryTurboParts } from '../../../src/game/career/tuning/factoryTurboModel';
import { ENGINE_FAMILIES } from '../../../src/game/career/tuning/chapter2Parts';
import { auditPartGain, auditPartStages } from '../../../src/game/career/tuning/partGain';
import { findPart } from '../../../src/game/career/tuning/parts';

describe('auditoria de comandos clássicos e remaps legados', () => {
  it('exige o turbo para os novos comandos e conserva o ID do perfil original de competição', () => {
    const gol = findCampaignCar('vw-gol-gts-1988')!;
    const support = ['turbo-basic', 'clutch-reinforced'];
    let previous = 0;
    for (const id of ['cam-turbo-street', 'cam-turbo-sport', 'cam-turbo']) {
      const turbo = resolveBuild(gol, [...support, id], {}, 1);
      if (!turbo.ok) throw new Error(turbo.errors.join('\n'));
      expect(turbo.car.engine.cam.intakeLiftMm).toBeGreaterThan(previous);
      previous = turbo.car.engine.cam.intakeLiftMm;
    }
    expect(resolveBuild(gol, ['cam-turbo-street'], {}, 1).ok).toBe(false);
    expect(resolveBuild(gol, ['cam-turbo-sport'], {}, 1).ok).toBe(false);
  });

  it('mede cada mapa Stage 1 a 3 da família como ganho real, com o hardware que ele exige', () => {
    const bmw = findCampaignCar('bmw-320i-f30-2014')!;
    const track = TRACKS.find((entry) => entry.id === 'test-track')!;
    for (const id of ['ecu-map-bmw-n20-s1', 'ecu-map-bmw-n20-s2', 'ecu-map-bmw-n20-s3']) {
      const audit = auditPartGain(bmw, findPart(id)!, track, 2);
      expect(audit.status, `${id}: ${'reasons' in audit ? audit.reasons.join('; ') : ''}`).toBe('gain');
    }
  }, 60_000);

  it.each([
    ['gm-astra-2011', 'gm-familia2'],
    ['honda-civic-si-2008', 'honda-k20'],
    ['nissan-350z-2006', 'nissan-vq35de'],
    ['nissan-370z-2014', 'nissan-vq37vhr'],
  ] as const)('mede os três mapas de conversão de %s sobre o mesmo kit instalado', (carId, family) => {
    const car = findCampaignCar(carId)!;
    const track = TRACKS.find((entry) => entry.id === 'test-track')!;
    const maps = [1, 2, 3].map((tier) => findPart(`ecu-conversion-${family}-s${tier}`)!);
    const comparisons = auditPartStages(car, maps, track, 2, true);
    expect(comparisons.map((entry) => entry.previous)).toEqual([null, maps[0]!.id, maps[1]!.id]);
    for (const { audit } of comparisons) {
      expect(audit.status, 'reasons' in audit ? audit.reasons.join('; ') : '').toBe('gain');
      if ('gain' in audit) {
        const { context, eighthBeforeS, etBefore, kilometerBeforeS, eighthAfterS, etAfter, kilometerAfterS } = audit.gain;
        expect(context).toContain(`conversion-turbo-${family}-s3`);
        expect(eighthBeforeS).toBeGreaterThan(0);
        expect(eighthBeforeS).toBeLessThan(etBefore);
        expect(kilometerBeforeS).toBeGreaterThan(etBefore);
        expect(eighthAfterS).toBeGreaterThan(0);
        expect(eighthAfterS).toBeLessThan(etAfter);
        expect(kilometerAfterS).toBeGreaterThan(etAfter);
      }
    }
    expect(auditPartGain(car, maps[2]!, track, 2, true).status).toBe('gain');
    expect(resolveBuild(car, [maps[0]!.id], {}, 2).ok).toBe(false);
  }, 60_000);

  it('mantém cópias independentes dos resultados térmicos e mecânicos reutilizados', () => {
    const bmw = findCampaignCar('bmw-320i-f30-2014')!;
    const ecu = findPart('ecu-map-bmw-n20-s1');
    if (ecu?.category !== 'ecu') throw new Error('Remap legado ausente');
    const parts = { family: ENGINE_FAMILIES['bmw-n20']!, ecu };
    const first = applyFactoryTurboParts(bmw.engine, parts);
    const reference = first.engine.torqueCurve.torqueNm[0]!;
    first.engine.torqueCurve.torqueNm[0] = -100;
    const next = applyFactoryTurboParts(bmw.engine, parts);
    expect(next.engine.torqueCurve.torqueNm[0]).toBe(reference);
    expect(next.engine).not.toBe(first.engine);
  });
});
