import type { CarConfig, TrackConfig } from '../../../data/schema';
import { runAccelerationTest } from '../../race/accelerationTest';
import { RACE_DISTANCES } from '../../race/RaceController';
import { boostRangeForParts, resolveBuild, type BuildResult, type ResolverVersion } from './BuildResolver';
import { compareTorqueBands } from './breathingModel';
import { familyOf, forEngine, incompatibility, transmissionKindOf } from './BuildResolverV2';
import { findPart, type EcuPart, type PartDef } from './parts';
import { reliabilityLimits } from './EngineReliability';
import { physicalSlotOf, progressionOf } from './partProgression';
import { EngineThermalModel } from '../../../physics/engine/EngineThermalModel';
import { TireModel } from '../../../physics/vehicle/TireModel';
import { isModernBreathingPart } from './modernBreathing';
import { MODERN_CONVERSION_PARTS } from './modernConversionParts';

/**
 * Workshop audit: the gain of one part on one car, measured with the real physics (factory-style
 * acceleration test with the AI driver) against the same car without it. Parts that only work on
 * top of others (a turbine needs a turbo kit) are measured on the smallest build that accepts them.
 */
export interface PartGain {
  partId: string;
  carId: string;
  /** Supporting parts installed in both builds. */
  context: string[];
  cvBefore: number;
  cvAfter: number;
  torqueBeforeNm: number;
  torqueAfterNm: number;
  torqueBands: ReturnType<typeof compareTorqueBands>;
  redlineBeforeRpm: number;
  redlineAfterRpm: number;
  massBeforeKg: number;
  massAfterKg: number;
  gripBefore: number;
  gripAfter: number;
  rollingBefore: number;
  rollingAfter: number;
  axleLoadTransferBefore: number;
  axleLoadTransferAfter: number;
  intakeRestrictionBeforeKPa: number | null;
  intakeRestrictionAfterKPa: number | null;
  exhaustRestrictionBeforeKPa: number | null;
  exhaustRestrictionAfterKPa: number | null;
  throttleBeforeS: number;
  throttleAfterS: number;
  burnBeforeDeg: number;
  burnAfterDeg: number;
  knockBefore: number;
  knockAfter: number;
  chargeTemperatureBeforeK: number | null;
  chargeTemperatureAfterK: number | null;
  wastegateBeforeBar: number | null;
  wastegateAfterBar: number | null;
  knockFreeBeforeBar: number | null;
  knockFreeAfterBar: number | null;
  spoolTimeBeforeS: number | null;
  spoolTimeAfterS: number | null;
  boostTargetBeforeBar: number | null;
  boostTargetAfterBar: number | null;
  fuelTargetBeforeAfr: number | null;
  fuelTargetAfterAfr: number | null;
  mappedTorqueLimitBeforeNm: number | null;
  mappedTorqueLimitAfterNm: number | null;
  internalTorqueLimitBeforeNm: number | null;
  internalTorqueLimitAfterNm: number | null;
  sustainedTemperature?: { circuit: 'coolant' | 'oil'; beforeC: number; afterC: number };
  fuelCapacityBeforeKgS: number | null;
  fuelCapacityAfterKgS: number | null;
  legacyFuelLimitBeforeBar: number | null;
  legacyFuelLimitAfterBar: number | null;
  etBefore: number;
  etAfter: number;
  t100Before: number;
  t100After: number;
  hundredTo200BeforeS: number | null;
  hundredTo200AfterS: number | null;
  eighthBeforeS: number | null;
  eighthAfterS: number | null;
  kilometerBeforeS: number | null;
  kilometerAfterS: number | null;
  clutchBeforeNm: number;
  clutchAfterNm: number;
  couplingBeforeNm: number | null;
  couplingAfterNm: number | null;
  drivelineEfficiencyBefore: number;
  drivelineEfficiencyAfter: number;
  engineInertiaBeforeKgM2: number;
  engineInertiaAfterKgM2: number;
  /** Recommended safe engine speed (EngineReliability) before / after (rpm). */
  safeRpmBefore: number;
  safeRpmAfter: number;
  /** Launch speed of the clutch logic before / after (rpm). */
  launchRpmBefore: number;
  launchRpmAfter: number;
  boostHeadroom?: { beforeBar: number; afterBar: number };
}

export const WORKSHOP_DISTANCE_M = RACE_DISTANCES.quarter.m;
export const WORKSHOP_EXTENDED_DISTANCES_M = [RACE_DISTANCES.eighth.m, WORKSHOP_DISTANCE_M, RACE_DISTANCES.km.m] as const;

export type PartAudit =
  | { status: 'incompatible' | 'dependency-blocked' | 'invalid-build' | 'simulation-failed'; reasons: string[] }
  | { status: 'no-effect' | 'no-gain' | 'gain'; gain: PartGain };

/** Smallest supporting builds tried in order until the part fits. */
const CONTEXTS: readonly string[][] = [
  [],
  ['clutch-reinforced'],
  ['turbo-basic', 'clutch-reinforced'],
  ['turbo-basic', 'clutch-reinforced', 'injectors'],
  ['turbo-basic', 'clutch-ceramic-race', 'injectors', 'rods-reinforced'],
  ['turbo-medium', 'clutch-ceramic-race', 'injectors', 'rods-reinforced', 'compression-low'],
  ['turbo-strong', 'clutch-ceramic-race', 'fuel-pump', 'forged-kit', 'compression-low'],
  ['ecu-programmable'],
  ['ecu-programmable', 'dct-upgrade'],
  ['ecu-programmable', 'at-upgrade'],
  // Stage 2 map: on its own hardware (downpipe, intercooler), with forged internals and a gearbox upgrade
  ['downpipe-catless', 'intercooler-race'],
  ['downpipe-catless', 'intercooler-race', 'clutch-reinforced'],
  ['downpipe-catless', 'intercooler-race', 'dct-upgrade'],
  ['downpipe-catless', 'intercooler-race', 'at-upgrade'],
  ['downpipe-catless', 'intercooler-race', 'pistons-forged-modern', 'clutch-reinforced'],
  ['downpipe-catless', 'intercooler-race', 'pistons-forged-modern', 'dct-upgrade'],
  ['downpipe-catless', 'intercooler-race', 'pistons-forged-modern', 'at-upgrade'],
  ['compression-celta-turbo', 'clutch-reinforced'],
  ['compression-celta-turbo', 'turbo-basic', 'clutch-reinforced'],
  ['compression-celta-turbo-s2', 'turbo-basic', 'clutch-ceramic-race', 'injectors', 'rods-reinforced', 'ecu-race', 'ignition-race'],
  ['compression-celta-turbo-s2', 'turbo-medium', 'clutch-ceramic-race', 'injectors', 'rods-reinforced', 'ecu-race', 'ignition-race'],
  ['compression-celta-turbo-s3', 'turbo-strong', 'clutch-ceramic-race', 'fuel-pump', 'forged-kit', 'ecu-race', 'ignition-race'],
];

const requiresTurbo = (id: string): boolean => {
  const p = findPart(id);
  return !!p && 'requiresTurbo' in p && !!p.requiresTurbo;
};

/** Build of `ids` (null when the resolver refuses it). */
function build(car: CarConfig, ids: string[], version: ResolverVersion) {
  const r = resolveBuild(car, ids, {}, version);
  return r.ok ? r : null;
}

/** Compare chamber geometry at the same pressure, outside the wastegate's default map. */
const classicCompressionTune = { boostBar: 0.8 };

interface AccelerationMeasurement {
  et: number;
  t100: number;
  hundredTo200S: number | null;
  eighthS: number | null;
  kilometerS: number | null;
}

export const WORKSHOP_ACCELERATION_LIMIT_S = 45;
const measured = new WeakMap<TrackConfig, Map<string, AccelerationMeasurement>>();
function measure(key: string, car: CarConfig, track: TrackConfig, extendedSplits: boolean): AccelerationMeasurement {
  const cache = measured.get(track) ?? new Map();
  measured.set(track, cache);
  const cacheKey = extendedSplits ? `extended:${key}` : key;
  const hit = cache.get(cacheKey);
  if (hit) return hit;
  const r = runAccelerationTest(car, track, {
    speedsKmh: extendedSplits ? [100, 200] : [100],
    distancesM: extendedSplits ? WORKSHOP_EXTENDED_DISTANCES_M : [WORKSHOP_DISTANCE_M],
    maxS: WORKSHOP_ACCELERATION_LIMIT_S,
    stopAtLastSplit: true,
  });
  const t100 = r.speedTimes.get(100) ?? Infinity;
  const t200 = r.speedTimes.get(200);
  const m = {
    et: r.distanceTimes.get(WORKSHOP_DISTANCE_M) ?? Infinity,
    t100,
    hundredTo200S: t200 != null && Number.isFinite(t100) ? t200 - t100 : null,
    eighthS: r.distanceTimes.get(RACE_DISTANCES.eighth.m) ?? null,
    kilometerS: r.distanceTimes.get(RACE_DISTANCES.km.m) ?? null,
  };
  cache.set(cacheKey, m);
  return m;
}

function physicsSignature(car: CarConfig): string {
  const { id, name, description, visual, ...physics } = car;
  return JSON.stringify(physics);
}

type ValidBuild = Extract<BuildResult, { ok: true }>;

function compareBuilds(base: ValidBuild, after: ValidBuild, part: PartDef, context: string[], track: TrackConfig, extendedSplits: boolean): PartAudit {
  let a: ReturnType<typeof measure>;
  let b: ReturnType<typeof measure>;
  try {
    a = measure(base.key, base.car, track, extendedSplits);
    b = measure(after.key, after.car, track, extendedSplits);
  } catch (error) {
    return { status: 'simulation-failed', reasons: [String(error)] };
  }
  if (!Number.isFinite(a.et) || !Number.isFinite(b.et)) {
    return { status: 'simulation-failed', reasons: ['Uma das provas não completou a distância de referência.'] };
  }
  const grip = (car: CarConfig): number => {
    const tire = new TireModel(car.tires);
    tire.temperatureC = track.surfaceTempC;
    return car.tires.muPeak * tire.gripFactor;
  };
  const loadTransfer = (car: CarConfig): number => (car.drivenAxle === 'front' ? -1 : 1) * car.cgHeightM / car.wheelbaseM;
  const gain: PartGain = {
    partId: part.id,
    carId: base.car.id,
    context,
    cvBefore: base.peakPowerCv,
    cvAfter: after.peakPowerCv,
    torqueBeforeNm: base.peakTorqueNm,
    torqueAfterNm: after.peakTorqueNm,
    torqueBands: compareTorqueBands(base.car.engine, after.car.engine),
    redlineBeforeRpm: base.car.engine.revLimitRpm,
    redlineAfterRpm: after.car.engine.revLimitRpm,
    massBeforeKg: base.car.massKg,
    massAfterKg: after.car.massKg,
    gripBefore: grip(base.car),
    gripAfter: grip(after.car),
    rollingBefore: base.car.tires.rollingResistance,
    rollingAfter: after.car.tires.rollingResistance,
    axleLoadTransferBefore: loadTransfer(base.car),
    axleLoadTransferAfter: loadTransfer(after.car),
    intakeRestrictionBeforeKPa: base.car.engine.breathing?.airFilterDropKPa ?? null,
    intakeRestrictionAfterKPa: after.car.engine.breathing?.airFilterDropKPa ?? null,
    exhaustRestrictionBeforeKPa: base.exhaustRestrictionKPa ?? base.car.engine.breathing?.exhaustBackPressureKPa ?? null,
    exhaustRestrictionAfterKPa: after.exhaustRestrictionKPa ?? after.car.engine.breathing?.exhaustBackPressureKPa ?? null,
    throttleBeforeS: base.car.engine.throttle.responseTimeS,
    throttleAfterS: after.car.engine.throttle.responseTimeS,
    burnBeforeDeg: base.car.engine.combustion.burnDurationDeg,
    burnAfterDeg: after.car.engine.combustion.burnDurationDeg,
    knockBefore: base.knockLoss,
    knockAfter: after.knockLoss,
    chargeTemperatureBeforeK: base.chargeTemperatureAtTargetK ?? null,
    chargeTemperatureAfterK: after.chargeTemperatureAtTargetK ?? null,
    wastegateBeforeBar: wastegateLimit(base),
    wastegateAfterBar: wastegateLimit(after),
    spoolTimeBeforeS: base.car.engine.turbo?.spoolTimeS ?? null,
    spoolTimeAfterS: after.car.engine.turbo?.spoolTimeS ?? null,
    boostTargetBeforeBar: base.car.engine.turbo?.maxBoostBar ?? null,
    boostTargetAfterBar: after.car.engine.turbo?.maxBoostBar ?? null,
    fuelTargetBeforeAfr: base.car.engine.fueling?.airFuelRatio ?? null,
    fuelTargetAfterAfr: after.car.engine.fueling?.airFuelRatio ?? null,
    mappedTorqueLimitBeforeNm: base.mappedTorqueLimitNm ?? null,
    mappedTorqueLimitAfterNm: after.mappedTorqueLimitNm ?? null,
    fuelCapacityBeforeKgS: base.car.engine.fueling?.maxFuelKgS ??
      ('fuelCapacityScale' in part && after.car.engine.fueling ? after.car.engine.fueling.maxFuelKgS / part.fuelCapacityScale : null),
    fuelCapacityAfterKgS: after.car.engine.fueling?.maxFuelKgS ?? null,
    legacyFuelLimitBeforeBar: legacyFuelLimit(base),
    legacyFuelLimitAfterBar: legacyFuelLimit(after),
    etBefore: a.et,
    etAfter: b.et,
    t100Before: a.t100,
    t100After: b.t100,
    hundredTo200BeforeS: a.hundredTo200S,
    hundredTo200AfterS: b.hundredTo200S,
    eighthBeforeS: a.eighthS,
    eighthAfterS: b.eighthS,
    kilometerBeforeS: a.kilometerS,
    kilometerAfterS: b.kilometerS,
    clutchBeforeNm: base.car.transmission.clutch.maxTorqueNm,
    clutchAfterNm: after.car.transmission.clutch.maxTorqueNm,
    couplingBeforeNm: base.car.awd?.centerCouplingNm ?? null,
    couplingAfterNm: after.car.awd?.centerCouplingNm ?? null,
    drivelineEfficiencyBefore: base.car.transmission.efficiency * (base.car.awd?.transferEfficiency ?? 1),
    drivelineEfficiencyAfter: after.car.transmission.efficiency * (after.car.awd?.transferEfficiency ?? 1),
    engineInertiaBeforeKgM2: base.car.engine.inertiaKgM2,
    engineInertiaAfterKgM2: after.car.engine.inertiaKgM2,
    safeRpmBefore: reliabilityLimits(base.car, base.parts.map((p) => p.id)).recommendedSafeRpm,
    safeRpmAfter: reliabilityLimits(after.car, after.parts.map((p) => p.id)).recommendedSafeRpm,
    launchRpmBefore: base.car.transmission.clutch.launchRpm,
    launchRpmAfter: after.car.transmission.clutch.launchRpm,
    knockFreeBeforeBar: base.knockFreeBoostBar ?? null,
    knockFreeAfterBar: after.knockFreeBoostBar ?? null,
    internalTorqueLimitBeforeNm: base.internalTorqueLimitNm ?? null,
    internalTorqueLimitAfterNm: after.internalTorqueLimitNm ?? null,
  };
  const effect = physicsSignature(base.car) !== physicsSignature(after.car) ||
    gain.safeRpmBefore !== gain.safeRpmAfter || gain.exhaustRestrictionBeforeKPa !== gain.exhaustRestrictionAfterKPa ||
    gain.wastegateBeforeBar !== gain.wastegateAfterBar ||
    gain.internalTorqueLimitBeforeNm !== gain.internalTorqueLimitAfterNm;
  const fuelGain = 'fuelCapacityScale' in part && gain.fuelCapacityBeforeKgS !== null && gain.fuelCapacityAfterKgS !== null &&
    gain.fuelCapacityAfterKgS - gain.fuelCapacityBeforeKgS >= 0.0001 && gain.etAfter - gain.etBefore <= 0.05;
  const group = progressionOf(part)?.group;
  if (part.category === 'cooling-radiator' || part.category === 'cooling-oil' || part.category === 'cooling-fan') {
    const circuit = part.category === 'cooling-oil' ? 'oil' : 'coolant';
    const speedMps = part.category === 'cooling-fan' ? 0 : 20;
    // Sustained-load bench. Hold heat input, ambient and airflow constant for both circuits.
    const powerW = base.car.engine.ratedPowerCv * 735.5 * 1.15;
    const test = (engine: CarConfig['engine']): number => {
      const model = new EngineThermalModel(engine);
      for (let second = 0; second < 100; second++) model.step(1, powerW, 30, speedMps);
      return circuit === 'oil' ? model.oilC : model.coolantC;
    };
    gain.sustainedTemperature = { circuit, beforeC: test(base.car.engine), afterC: test(after.car.engine) };
  }
  const thermal = gain.sustainedTemperature;
  const coolingGain = thermal !== undefined && thermal.beforeC - thermal.afterC >= 0.2 &&
    gain.etAfter - gain.etBefore <= 0.08;
  const internalGain = group === 'modern-rotating-assembly' && gain.safeRpmAfter - gain.safeRpmBefore >= 100 &&
    gain.engineInertiaAfterKgM2 < gain.engineInertiaBeforeKgM2 && gain.etAfter - gain.etBefore <= 0.05;
  const internalCapacityGain = (part.category === 'pistons' || part.category === 'engine-internals') &&
    gain.etAfter - gain.etBefore <= 0.05 &&
    gain.internalTorqueLimitBeforeNm !== null && gain.internalTorqueLimitAfterNm !== null &&
    gain.internalTorqueLimitAfterNm - gain.internalTorqueLimitBeforeNm >= 20;
  const compressionGain = (group === 'modern-na-compression' || group === 'classic-na-compression') &&
    gain.cvAfter - gain.cvBefore >= 0.15 && gain.etAfter - gain.etBefore <= NOT_WORSE_S;
  const turboCompressionGain = (group === 'classic-turbo-compression' && gain.knockBefore - gain.knockAfter >= 0.002) ||
    (group === 'modern-turbo-compression' && gain.knockFreeBeforeBar !== null && gain.knockFreeAfterBar !== null &&
      gain.knockFreeAfterBar - gain.knockFreeBeforeBar >= 0.015);
  const ignitionGain = (group === 'modern-ignition' || group === 'classic-ignition' || group === 'classic-ecu') &&
    gain.burnBeforeDeg - gain.burnAfterDeg >= 0.1 &&
    gain.etAfter - gain.etBefore <= 0.05;
  const legacyFuelGain = group === 'classic-fuel' && gain.legacyFuelLimitBeforeBar !== null &&
    gain.legacyFuelLimitAfterBar !== null && gain.legacyFuelLimitAfterBar - gain.legacyFuelLimitBeforeBar >= 0.05 - 1e-9 &&
    gain.etAfter - gain.etBefore <= 0.05;
  // Track time can trade off against high-flow output, as for the high-rpm cylinder-head series.
  const turboFlowGain = group === 'modern-factory-turbo' && gain.etAfter - gain.etBefore <= 0.08 &&
    gain.cvAfter - gain.cvBefore >= 0.5 && gain.exhaustRestrictionBeforeKPa !== null && gain.exhaustRestrictionAfterKPa !== null &&
    gain.exhaustRestrictionBeforeKPa - gain.exhaustRestrictionAfterKPa >= 0.1;
  const classicTurbineGain = group === 'classic-turbine' && gain.etAfter - gain.etBefore <= 0.05 &&
    gain.exhaustRestrictionBeforeKPa !== null && gain.exhaustRestrictionAfterKPa !== null &&
    gain.exhaustRestrictionBeforeKPa - gain.exhaustRestrictionAfterKPa >= 0.25;
  const chargeCoolingGain = (group === 'modern-intercooler' || group === 'classic-intercooler') && gain.etAfter - gain.etBefore <= 0.05 &&
    gain.chargeTemperatureBeforeK !== null && gain.chargeTemperatureAfterK !== null &&
    gain.chargeTemperatureBeforeK - gain.chargeTemperatureAfterK >= 0.5;
  const improvement = isGain(gain) || breathingGain(part, gain) || drivelineGain(part, gain) ||
    topEndGain(part, gain) || fuelGain || internalGain || internalCapacityGain || compressionGain || ignitionGain || turboFlowGain || chargeCoolingGain ||
    classicTurbineGain || turboCompressionGain || pressureControlGain(group, gain) || coolingGain || chassisGain(group, gain) || legacyFuelGain;
  return { status: !effect ? 'no-effect' : improvement ? 'gain' : 'no-gain', gain };
}

function legacyFuelLimit(build: ValidBuild): number | null {
  if (build.version !== 1 || build.car.engine.induction !== 'turbo') return null;
  for (const part of build.parts) {
    if ('mod' in part && part.mod.fuelBoostLimitBar !== undefined) return part.mod.fuelBoostLimitBar;
  }
  return 0.95;
}

function chassisGain(group: string | undefined, gain: PartGain): boolean {
  if (gain.etAfter - gain.etBefore > 0.08) return false;
  if (group === 'tire-compound' || group === 'tire-width') return gain.gripAfter - gain.gripBefore >= 0.01;
  if (group === 'tire-pressure') return gain.rollingBefore - gain.rollingAfter >= 0.0001;
  if (group === 'weight-reduction') return gain.massBeforeKg - gain.massAfterKg >= 10;
  if (group === 'launch-suspension') return gain.axleLoadTransferAfter - gain.axleLoadTransferBefore >= 0.002;
  return false;
}

function wastegateLimit(build: ValidBuild): number | null {
  if (build.wastegateLimitBar !== undefined) return build.wastegateLimitBar;
  if (build.version !== 1 || !build.car.engine.turbo) return null;
  return boostRangeForParts(build.parts.map((part) => part.id))?.[1] ?? null;
}

function pressureControlGain(group: string | undefined, gain: PartGain): boolean {
  if (gain.etAfter - gain.etBefore > 0.05) return false;
  if (group === 'modern-wastegate')
    return gain.wastegateBeforeBar !== null && gain.wastegateAfterBar !== null &&
      gain.wastegateAfterBar - gain.wastegateBeforeBar >= 0.1;
  if (group === 'classic-wastegate')
    return gain.wastegateBeforeBar !== null && gain.wastegateAfterBar !== null &&
      gain.wastegateAfterBar - gain.wastegateBeforeBar >= 0.02 - 1e-9;
  if (group === 'modern-boost-control')
    return gain.spoolTimeBeforeS !== null && gain.spoolTimeAfterS !== null &&
      gain.spoolTimeBeforeS - gain.spoolTimeAfterS >= 0.005;
  return false;
}

function topEndGain(part: PartDef, gain: PartGain): boolean {
  const legacyTurboCam = progressionOf(part)?.group === 'classic-turbo-cam';
  if ((!legacyTurboCam && (part.since !== 2 || !part.progression)) || gain.etAfter - gain.etBefore > 0.08) return false;
  if (part.category !== 'camshaft' && part.category !== 'cylinder-head' && part.category !== 'intake-manifold') return false;
  const high = gain.torqueBands.at(-1)!;
  return gain.cvAfter - gain.cvBefore >= 0.2 || high.afterNm - high.beforeNm >= 0.2;
}

function drivelineGain(part: PartDef, gain: PartGain): boolean {
  const progression = progressionOf(part);
  if (!progression || gain.etAfter - gain.etBefore > 0.05) return false;
  if (part.category === 'flywheel' || part.category === 'engine-flywheel')
    return gain.engineInertiaBeforeKgM2 - gain.engineInertiaAfterKgM2 >= 0.001;
  const classicDriveline = progression.group === 'classic-clutch' || progression.group === 'classic-final-drive' ||
    progression.group === 'classic-manual-gearbox';
  if (part.since !== 2 && !classicDriveline) return false;
  if (part.category === 'clutch' || part.category === 'gearbox') return gain.clutchAfterNm - gain.clutchBeforeNm >= GAIN_CLUTCH_NM;
  if (part.category === 'awd')
    return gain.couplingAfterNm !== null && gain.couplingBeforeNm !== null && gain.couplingAfterNm - gain.couplingBeforeNm >= 10;
  if (part.category === 'differential' || part.category === 'transmission-gearbox')
    return gain.drivelineEfficiencyAfter - gain.drivelineEfficiencyBefore >= 0.001;
  return false;
}

function breathingGain(part: PartDef, gain: PartGain): boolean {
  const group = progressionOf(part)?.group;
  if (part.category !== 'exhaust' && !isModernBreathingPart(part) && group !== 'classic-throttle' && group !== 'modern-intake-filter' &&
    !group?.startsWith('classic-exhaust-') && !group?.startsWith('modern-exhaust-')) return false;
  // These street parts should not worsen the reference pass enough to outweigh the hardware gain.
  if (gain.etAfter - gain.etBefore > 0.05) return false;
  const reduction = (before: number | null, after: number | null): boolean =>
    before !== null && after !== null && before - after >= 0.1;
  if (part.category === 'intake-airbox' || part.category === 'intake-filter')
    return reduction(gain.intakeRestrictionBeforeKPa, gain.intakeRestrictionAfterKPa);
  if (part.category === 'intake-throttle') return gain.throttleBeforeS - gain.throttleAfterS >= 0.001;
  return reduction(gain.exhaustRestrictionBeforeKPa, gain.exhaustRestrictionAfterKPa);
}

/** The Competition map of a factory turbo (it asks for the big turbine, which itself needs a programmable or Competition ECU). */
const isCompetitionMap = (part: PartDef): part is EcuPart => part.category === 'ecu' && !!(part as EcuPart).minTurboFlowScale;

/**
 * The Competition map cannot be measured against "no ECU": its hardware (big turbine) is only valid with a
 * programmable ECU or the map itself. It is compared with the programmable ECU on the same hardware.
 */
function auditCompetitionMap(car: CarConfig, part: EcuPart, track: TrackConfig, version: ResolverVersion, extendedSplits: boolean): PartAudit {
  const family = familyOf(car);
  const context = [
    `fuel-${family}-s3`, supportedTransmission(car), `rotating-assembly-${family}-s3`, `charge-cooler-${family}-s3`,
    `exhaust-downpipe-${family}-s3`, `factory-turbo-${family}-s3`,
  ];
  const before = resolveBuild(car, [...context, 'ecu-programmable'], {}, version);
  const after = resolveBuild(car, [...context, part.id], {}, version);
  if (!before.ok || !after.ok) return { status: 'invalid-build', reasons: [...(before.ok ? [] : before.errors), ...(after.ok ? [] : after.errors)] };
  return compareBuilds(before, after, part, context, track, extendedSplits);
}

/** Classifies every attempted pairing, including failures to produce comparable runs. */
export function auditPartGain(car: CarConfig, part: PartDef, track: TrackConfig, version: ResolverVersion, extendedSplits = false): PartAudit {
  const incompatible = incompatibility(car, part);
  if (incompatible) return { status: 'incompatible', reasons: [incompatible] };
  if (version === 1 && part.since === 2) return { status: 'incompatible', reasons: ['Peça requer resolver 2.'] };
  if (isCompetitionMap(part)) return auditCompetitionMap(car, part, track, version, extendedSplits);
  if (progressionOf(part)?.objective === 'boost-headroom')
    return auditBoostHeadroom(car, [part], track, version, extendedSplits)[0]!.audit;
  if ('conversionPreparation' in part && part.conversionPreparation)
    return auditConversionCompression(car, part, track, version, extendedSplits);
  const errors = new Set<string>();
  const candidates = auditContexts(car, part);
  const tune = progressionOf(part, familyOf(car), car.id)?.group === 'classic-turbo-compression' ? classicCompressionTune : {};
  for (const ctx0 of candidates) {
    const ctx = ctx0.filter((id) => findPart(id)?.category !== part.category);
    // a turbo kit is compared with the same build without any turbo hardware
    const baseIds = part.category === 'turbo' ? ctx.filter((id) => !requiresTurbo(id) && findPart(id)?.category !== 'turbo') : ctx;
    const base = resolveBuild(car, baseIds, tune, version);
    if (!base.ok) continue;
    const withPart = resolveBuild(car, [...ctx, part.id], tune, version);
    if (!withPart.ok) {
      for (const error of withPart.errors) errors.add(error);
      continue;
    }
    return compareBuilds(base, withPart, part, baseIds, track, extendedSplits);
  }
  const reasons = [...errors];
  // Existing resolvers expose human-readable validation errors rather than structured codes.
  const missingSupport = /exige|instale|insuficiente/;
  return {
    status: reasons.length > 0 && reasons.every((reason) => missingSupport.test(reason)) ? 'dependency-blocked' : 'invalid-build',
    reasons: reasons.length ? reasons : ['Nenhum contexto de referência produziu um build válido.'],
  };
}

export interface StageComparison {
  previous: string | null;
  next: string;
  audit: PartAudit;
}

function supportedTransmission(car: CarConfig): string {
  const kind = transmissionKindOf(car);
  // heavy support builds: the strongest clutch of the family (the classic one on chapter 1 engines)
  const clutch = car.engine.family ? `clutch-${familyOf(car)}-s3` : 'clutch-reinforced';
  return kind === 'manual' ? clutch : kind === 'dual-clutch' ? 'dct-upgrade' : 'at-upgrade';
}

function conversionSupport(car: CarConfig): string[] {
  const family = familyOf(car);
  const chamber = MODERN_CONVERSION_PARTS.find((part) =>
    part.category === 'engine-compression' && !incompatibility(car, part));
  return [
    ...(chamber ? [chamber.id] : []),
    `conversion-oil-${family}`, `fuel-${family}-s3`, `ignition-${family}-s3`, `rotating-assembly-${family}-s3`, supportedTransmission(car),
  ];
}

/** Reference contexts with the classic-only supports swapped for the car's own Stage 1 (modern engines). */
function auditContexts(car: CarConfig, part: PartDef): readonly string[][] {
  return rawAuditContexts(car, part).map((ctx) => ctx.map((id) => forEngine(car, id)));
}

function rawAuditContexts(car: CarConfig, part: PartDef): readonly string[][] {
  const group = progressionOf(part, familyOf(car), car.id)?.group;
  if (group === 'classic-turbo-kit') return [[
    'clutch-ceramic-race', 'fuel-pump', 'forged-kit', 'ecu-race', 'ignition-race',
    ...(car.id === 'gm-celta-2003' ? ['compression-celta-turbo-s3'] : []),
  ]];
  if (group === 'classic-turbo-compression') return [['turbo-basic', 'clutch-ceramic-race']];
  if (group === 'launch-control') {
    if (car.engine.family === 'psa-prince-thp') return [['tires-sport']];
    if (car.engine.family === 'honda-k20') return [['tires-semislick']];
  }
  if (group === 'classic-fuel') return CONTEXTS.filter((context) => context.some((id) => findPart(id)?.category === 'turbo'));
  if (car.engine.family === 'toyota-2gr-fse' &&
    (group === 'weight-reduction' || part.id === 'suspension-drag-rwd')) {
    return [['tires-sport']];
  }
  if (car.engine.family === 'mercedes-m276' && (group === 'tire-compound' || group === 'tire-width'))
    return [['at-upgrade']];
  if ('conversion' in part && part.conversion) return [conversionSupport(car)];
  if (part.category === 'ecu' && part.conversionTier) {
    // Compare all maps on one compatible kit that satisfies every stage in the sequence.
    const kit = MODERN_CONVERSION_PARTS.find((candidate) =>
      candidate.category === 'turbo' && candidate.progression?.tier === 3 && !incompatibility(car, candidate));
    return kit ? [[...conversionSupport(car), kit.id]] : [];
  }
  if (part.category === 'ecu' && part.fuelTargetScale !== undefined) {
    const family = familyOf(car);
    return [[
      `fuel-${family}-s3`, supportedTransmission(car),
      ...(car.engine.induction === 'turbo' ? [`rotating-assembly-${family}-s3`, `charge-cooler-${family}-s3`] : []),
    ]];
  }
  if ('factoryTurboStage' in part && part.factoryTurboStage) {
    const family = familyOf(car);
    return [[
      'ecu-programmable', 'intercooler-race', `fuel-${family}-s3`,
      `rotating-assembly-${family}-s3`, supportedTransmission(car),
    ]];
  }
  return CONTEXTS;
}

function auditConversionCompression(car: CarConfig, part: PartDef, track: TrackConfig, version: ResolverVersion, extendedSplits: boolean): PartAudit {
  const kit = MODERN_CONVERSION_PARTS.find((option) =>
    option.category === 'turbo' && option.progression?.tier === 3 && !incompatibility(car, option));
  const context = conversionSupport(car).filter((id) => id !== part.id);
  if (!kit) return { status: 'dependency-blocked', reasons: ['A família ainda não possui conversão compatível.'] };
  const aspirated = build(car, context, version);
  const withoutChamber = resolveBuild(car, [...context, kit.id], {}, version);
  const converted = resolveBuild(car, [...context, part.id, kit.id], {}, version);
  if (!aspirated || !converted.ok)
    return { status: 'invalid-build', reasons: converted.ok ? ['Referência aspirada inválida.'] : converted.errors };
  const audit = compareBuilds(withoutChamber.ok ? withoutChamber : aspirated, converted, part, context, track, extendedSplits);
  if (!('gain' in audit)) return audit;
  const beforeBar = withoutChamber.ok ? withoutChamber.car.engine.turbo?.maxBoostBar ?? 0 : 0;
  const afterBar = converted.car.engine.turbo?.maxBoostBar ?? 0;
  audit.gain.boostHeadroom = { beforeBar, afterBar };
  return { status: afterBar > beforeBar ? 'gain' : audit.status, gain: audit.gain };
}

function auditBoostHeadroom(car: CarConfig, stages: readonly PartDef[], track: TrackConfig, version: ResolverVersion, extendedSplits: boolean): StageComparison[] {
  const context = ['turbo-strong', 'clutch-ceramic-race', 'fuel-pump', 'forged-kit', 'ecu-race', 'ignition-race'];
  const [minimum, maximum] = boostRangeForParts(context)!;
  const supported = (part?: PartDef): { bar: number; build: ValidBuild | null } => {
    const parts = part ? [...context, part.id] : context;
    for (let step = Math.floor(maximum * 20 + 1e-6); step >= Math.ceil(minimum * 20); step--) {
      const bar = step / 20;
      const build = resolveBuild(car, parts, { boostBar: bar }, version);
      if (build.ok) return { bar, build };
    }
    return { bar: 0, build: null };
  };
  const limits = [supported(), ...stages.map(supported)];
  return stages.map((part, index): StageComparison => {
    const previous = stages[index - 1]?.id ?? null;
    const a = limits[index]!;
    const b = limits[index + 1]!;
    const reference = a.build ?? (index === 0 ? build(car, [], version) : null);
    if (!reference || !b.build)
      return { previous, next: part.id, audit: { status: 'invalid-build', reasons: ['O conjunto não aceitou pressão na faixa testada.'] } };
    const audit = compareBuilds(reference, b.build, part, context, track, extendedSplits);
    if ('gain' in audit) {
      audit.gain.boostHeadroom = { beforeBar: a.bar, afterBar: b.bar };
      return { previous, next: part.id, audit: { status: b.bar > a.bar ? 'gain' : 'no-gain', gain: audit.gain } };
    }
    return { previous, next: part.id, audit };
  });
}

/** Uses one support build for all comparisons in a progression group. */
export function auditPartStages(car: CarConfig, stages: readonly PartDef[], track: TrackConfig, version: ResolverVersion, extendedSplits = false): StageComparison[] {
  const first = stages[0];
  if (!first) return [];
  if (stages.some(isCompetitionMap)) {
    // the Competition map is measured on its own; the stages below it keep the usual chain
    const rest = stages.filter((part) => !isCompetitionMap(part));
    const chain = rest.length ? auditPartStages(car, rest, track, version, extendedSplits) : [];
    return stages.map((part, index) => {
      if (isCompetitionMap(part)) return { previous: stages[index - 1]?.id ?? null, next: part.id, audit: auditCompetitionMap(car, part, track, version, extendedSplits) };
      return chain.find((entry) => entry.next === part.id)!;
    });
  }
  if (progressionOf(first)?.objective === 'boost-headroom') return auditBoostHeadroom(car, stages, track, version, extendedSplits);
  const slot = physicalSlotOf(first);
  const specialization = progressionOf(first)?.specialization;
  const tune = progressionOf(first)?.group === 'classic-turbo-compression' ? classicCompressionTune : {};
  const errors = new Set<string>();
  const candidates = auditContexts(car, first);
  for (const candidate of candidates) {
    const context = candidate.filter((id) => {
      const support = findPart(id);
      return support && physicalSlotOf(support) !== slot;
    });
    const stock = resolveBuild(car, context, tune, version);
    if (!stock.ok) continue;
    if (specialization === 'turbo' && slot !== 'turbo' && stock.car.engine.induction !== 'turbo') continue;
    const builds: ValidBuild[] = [stock];
    for (const part of stages) {
      const result = resolveBuild(car, [...context, part.id], tune, version);
      if (result.ok) builds.push(result);
      else for (const error of result.errors) errors.add(error);
    }
    if (builds.length !== stages.length + 1) continue;
    return stages.map((part, index) => ({
      previous: stages[index - 1]?.id ?? null,
      next: part.id,
      audit: compareBuilds(builds[index]!, builds[index + 1]!, part, context, track, extendedSplits),
    }));
  }
  return stages.map((part, index) => ({
    previous: stages[index - 1]?.id ?? null,
    next: part.id,
    audit: { status: 'invalid-build', reasons: ['Nenhum contexto de apoio foi aceito por toda a sequência.', ...errors] },
  }));
}

/** Tolerances of the gain check (s, cv). NOT_WORSE_S is the run-to-run resolution of the test. */
export const GAIN_ET_S = 0.005;
export const NOT_WORSE_S = 0.01;
export const GAIN_CV = 0.3;
export const GAIN_CLUTCH_NM = 1;
export const GAIN_SAFE_RPM = 100;
export const GAIN_LAUNCH_RPM = 100;

/**
 * A part gains when it makes the car quicker over 402 m, or when it raises one of the car's
 * performance figures (power, clutch capacity, safe engine speed, launch speed) without costing time.
 */
export function isGain(g: PartGain): boolean {
  const dEt = g.etAfter - g.etBefore;
  if (dEt <= -GAIN_ET_S) return true;
  if (dEt > NOT_WORSE_S) return false;
  return (
    g.cvAfter - g.cvBefore >= GAIN_CV ||
    g.clutchAfterNm - g.clutchBeforeNm >= GAIN_CLUTCH_NM ||
    g.safeRpmAfter - g.safeRpmBefore >= GAIN_SAFE_RPM ||
    g.launchRpmAfter - g.launchRpmBefore >= GAIN_LAUNCH_RPM
  );
}
