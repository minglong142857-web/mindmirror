import type {
  CalibrationStimulus,
  CalibrationTrialObservation,
  LatentCognitiveVector,
  PosteriorCurvePoint,
  StructuredOptionSpec,
} from './types';
import { PRIOR_POPULATION_LATENT } from './types';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number, digits = 4): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function sigmoid(z: number): number {
  if (z >= 35) return 1;
  if (z <= -35) return 0;
  return 1 / (1 + Math.exp(-z));
}

export function binaryEntropyBits(p: number): number {
  const q = clamp(p, 1e-9, 1 - 1e-9);
  return -(q * Math.log2(q) + (1 - q) * Math.log2(1 - q));
}

export interface OptionValuationBreakdown {
  key: 'A' | 'B';
  gainTerm: number;
  lossPenalty: number;
  ambiguityAdjustment: number;
  discountFactor: number;
  controlBonus: number;
  modelBasedUtility: number;
  modelFreeCue: number;
  effectiveOmega: number;
  subjectiveValue: number;
}

export function evaluateOptionSubjectiveValue(
  option: StructuredOptionSpec,
  params: Pick<
    LatentCognitiveVector,
    | 'lossAversion'
    | 'riskCurvature'
    | 'ambiguityAversion'
    | 'temporalDiscountK'
    | 'controllabilityPremium'
    | 'modelBasedWeight'
  >,
  options: { timePressure?: boolean } = {},
): OptionValuationBreakdown {
  const rho = clamp(params.riskCurvature, 0.25, 1.5);
  const lambda = clamp(params.lossAversion, 0.4, 5.0);
  const eta = clamp(params.ambiguityAversion, -0.6, 1.8);
  const k = clamp(params.temporalDiscountK, 0.0005, 0.5);
  const gammaCtrl = clamp(params.controllabilityPremium, 0, 1.5);
  const omegaBase = clamp(params.modelBasedWeight, 0, 1);
  const effectiveOmega = options.timePressure ? omegaBase * 0.65 : omegaBase;

  const rawGainUtility = option.probGain * Math.pow(Math.max(0, option.gain), rho);
  const rawLossUtility = option.probLoss * lambda * Math.pow(Math.max(0, option.loss), rho);

  const effGainProb = clamp(option.probGain * (1 - eta * 0.72 * option.ambiguity), 0, 1);
  const effLossProb = clamp(option.probLoss + Math.max(0, eta) * 0.32 * option.ambiguity, 0, 1);

  const gainTerm = effGainProb * Math.pow(Math.max(0, option.gain), rho);
  const lossPenalty = effLossProb * lambda * Math.pow(Math.max(0, option.loss), rho);
  const ambiguityAdjustment = (gainTerm - lossPenalty) - (rawGainUtility - rawLossUtility);

  const discountFactor = 1 / (1 + k * Math.max(0, option.delayDays));
  const controlBonus = gammaCtrl * clamp(option.reversibility, 0, 1);
  const modelBasedUtility = discountFactor * (gainTerm - lossPenalty) + controlBonus;
  const modelFreeCue = option.sys1Cue;
  const subjectiveValue = effectiveOmega * modelBasedUtility + (1 - effectiveOmega) * modelFreeCue;

  return {
    key: option.key,
    gainTerm: round(gainTerm),
    lossPenalty: round(lossPenalty),
    ambiguityAdjustment: round(ambiguityAdjustment),
    discountFactor: round(discountFactor),
    controlBonus: round(controlBonus),
    modelBasedUtility: round(modelBasedUtility),
    modelFreeCue: round(modelFreeCue),
    effectiveOmega: round(effectiveOmega),
    subjectiveValue: round(subjectiveValue),
  };
}

export function choiceProbabilityA(
  stimulus: Pick<CalibrationStimulus, 'options' | 'timeLimitSec'>,
  params: Pick<
    LatentCognitiveVector,
    | 'lossAversion'
    | 'riskCurvature'
    | 'ambiguityAversion'
    | 'temporalDiscountK'
    | 'controllabilityPremium'
    | 'modelBasedWeight'
    | 'inverseTemperature'
  >,
  timePressureOverride?: boolean,
): { probA: number; svA: OptionValuationBreakdown; svB: OptionValuationBreakdown; deltaSv: number } {
  const timePressure = timePressureOverride ?? Boolean(stimulus.timeLimitSec && stimulus.timeLimitSec <= 10);
  const svA = evaluateOptionSubjectiveValue(stimulus.options[0], params, { timePressure });
  const svB = evaluateOptionSubjectiveValue(stimulus.options[1], params, { timePressure });
  const deltaSv = svA.subjectiveValue - svB.subjectiveValue;
  const tau = clamp(params.inverseTemperature, 0.4, 8.0);
  return {
    probA: sigmoid(tau * deltaSv),
    svA,
    svB,
    deltaSv: round(deltaSv),
  };
}

function linspace(min: number, max: number, count: number): number[] {
  if (count <= 1) return [min];
  const step = (max - min) / (count - 1);
  return Array.from({ length: count }, (_, idx) => round(min + idx * step, 5));
}

function gaussianLogPrior(x: number, mean: number, sd: number): number {
  const z = (x - mean) / sd;
  return -0.5 * z * z;
}

interface MarginalSummary {
  mean: number;
  map: number;
  ci95: [number, number];
  curve: PosteriorCurvePoint[];
}

function summarize1DPosterior(grid: number[], weights: number[]): MarginalSummary {
  const total = weights.reduce((acc, w) => acc + w, 0) || 1;
  const probs = weights.map((w) => w / total);
  let mean = 0;
  let maxIdx = 0;
  for (let i = 0; i < grid.length; i += 1) {
    mean += grid[i] * probs[i];
    if (probs[i] > probs[maxIdx]) maxIdx = i;
  }
  let cdf = 0;
  let low = grid[0];
  let high = grid[grid.length - 1];
  let foundLow = false;
  let foundHigh = false;
  for (let i = 0; i < grid.length; i += 1) {
    cdf += probs[i];
    if (!foundLow && cdf >= 0.025) {
      low = grid[i];
      foundLow = true;
    }
    if (!foundHigh && cdf >= 0.975) {
      high = grid[i];
      foundHigh = true;
    }
  }
  const maxP = Math.max(...probs, 1e-9);
  const curve = grid.map((x, idx) => ({ x: round(x, 4), density: round(probs[idx] / maxP, 4) }));
  return {
    mean: round(mean, 4),
    map: round(grid[maxIdx], 4),
    ci95: [round(low, 4), round(high, 4)],
    curve,
  };
}

export interface ValuationPosteriorResult {
  lossAversion: MarginalSummary;
  riskCurvature: MarginalSummary;
  ambiguityAversion: MarginalSummary;
  temporalDiscountK: MarginalSummary;
  controllabilityPremium: MarginalSummary;
  modelBasedWeight: MarginalSummary;
  inverseTemperature: MarginalSummary;
  trialCount: number;
}

const LAMBDA_GRID = linspace(0.6, 4.2, 25);
const RHO_GRID = linspace(0.45, 1.25, 17);
const ETA_GRID = linspace(-0.3, 1.3, 21);
const K_GRID = linspace(0.004, 0.20, 21);
const GAMMA_GRID = linspace(0.0, 1.0, 21);
const OMEGA_GRID = linspace(0.10, 0.95, 18);
const TAU_GRID = linspace(0.8, 5.2, 12);

export function fitValuationAndControlPosterior(
  trials: CalibrationTrialObservation[],
  stimulusById: Map<string, CalibrationStimulus>,
): ValuationPosteriorResult {
  const valid = trials.flatMap((trial) => {
    if (trial.paradigm === 'reversal_volatility') return [];
    const stim = stimulusById.get(trial.stimulusId);
    return stim ? [{ trial, stim }] : [];
  });

  const base = { ...PRIOR_POPULATION_LATENT };

  // Pass 1: Joint (lambda, rho, eta) on risk/loss/ambiguity + conflict trials
  const lreLogW = new Float64Array(LAMBDA_GRID.length * RHO_GRID.length * ETA_GRID.length);
  let idx = 0;
  for (let i = 0; i < LAMBDA_GRID.length; i += 1) {
    for (let j = 0; j < RHO_GRID.length; j += 1) {
      for (let m = 0; m < ETA_GRID.length; m += 1) {
        let lp =
          gaussianLogPrior(LAMBDA_GRID[i], 1.95, 0.85) +
          gaussianLogPrior(RHO_GRID[j], 0.88, 0.24) +
          gaussianLogPrior(ETA_GRID[m], 0.42, 0.55);
        for (const { trial, stim } of valid) {
          const pA = choiceProbabilityA(
            stim,
            { ...base, lossAversion: LAMBDA_GRID[i], riskCurvature: RHO_GRID[j], ambiguityAversion: ETA_GRID[m] },
            trial.timePressure,
          ).probA;
          const lik = trial.chosenKey === 'A' ? pA : 1 - pA;
          lp += Math.log(clamp(lik, 1e-6, 1 - 1e-6));
        }
        lreLogW[idx] = lp;
        idx += 1;
      }
    }
  }
  const maxLre = Math.max(...lreLogW);
  const lambdaMarg = new Array<number>(LAMBDA_GRID.length).fill(0);
  const rhoMarg = new Array<number>(RHO_GRID.length).fill(0);
  const etaMarg = new Array<number>(ETA_GRID.length).fill(0);
  idx = 0;
  for (let i = 0; i < LAMBDA_GRID.length; i += 1) {
    for (let j = 0; j < RHO_GRID.length; j += 1) {
      for (let m = 0; m < ETA_GRID.length; m += 1) {
        const w = Math.exp(lreLogW[idx] - maxLre);
        lambdaMarg[i] += w;
        rhoMarg[j] += w;
        etaMarg[m] += w;
        idx += 1;
      }
    }
  }
  const lossAversion = summarize1DPosterior(LAMBDA_GRID, lambdaMarg);
  const riskCurvature = summarize1DPosterior(RHO_GRID, rhoMarg);
  const ambiguityAversion = summarize1DPosterior(ETA_GRID, etaMarg);

  const stage1Params = {
    ...base,
    lossAversion: lossAversion.mean,
    riskCurvature: riskCurvature.mean,
    ambiguityAversion: ambiguityAversion.mean,
  };

  // Pass 2: Joint (k, gamma_ctrl) conditioned on stage-1 posterior mean
  const kgLogW = new Float64Array(K_GRID.length * GAMMA_GRID.length);
  idx = 0;
  for (let i = 0; i < K_GRID.length; i += 1) {
    for (let j = 0; j < GAMMA_GRID.length; j += 1) {
      let lp =
        gaussianLogPrior(K_GRID[i], 0.032, 0.045) +
        gaussianLogPrior(GAMMA_GRID[j], 0.38, 0.26);
      for (const { trial, stim } of valid) {
        const pA = choiceProbabilityA(
          stim,
          { ...stage1Params, temporalDiscountK: K_GRID[i], controllabilityPremium: GAMMA_GRID[j] },
          trial.timePressure,
        ).probA;
        const lik = trial.chosenKey === 'A' ? pA : 1 - pA;
        lp += Math.log(clamp(lik, 1e-6, 1 - 1e-6));
      }
      kgLogW[idx] = lp;
      idx += 1;
    }
  }
  const maxKg = Math.max(...kgLogW);
  const kMarg = new Array<number>(K_GRID.length).fill(0);
  const gammaMarg = new Array<number>(GAMMA_GRID.length).fill(0);
  idx = 0;
  for (let i = 0; i < K_GRID.length; i += 1) {
    for (let j = 0; j < GAMMA_GRID.length; j += 1) {
      const w = Math.exp(kgLogW[idx] - maxKg);
      kMarg[i] += w;
      gammaMarg[j] += w;
      idx += 1;
    }
  }
  const temporalDiscountK = summarize1DPosterior(K_GRID, kMarg);
  const controllabilityPremium = summarize1DPosterior(GAMMA_GRID, gammaMarg);

  const stage2Params = {
    ...stage1Params,
    temporalDiscountK: temporalDiscountK.mean,
    controllabilityPremium: controllabilityPremium.mean,
  };

  // Pass 3: Joint (omega, tau) executive control & inverse temperature
  const otLogW = new Float64Array(OMEGA_GRID.length * TAU_GRID.length);
  idx = 0;
  for (let i = 0; i < OMEGA_GRID.length; i += 1) {
    for (let j = 0; j < TAU_GRID.length; j += 1) {
      let lp =
        gaussianLogPrior(OMEGA_GRID[i], 0.58, 0.24) +
        gaussianLogPrior(TAU_GRID[j], 2.6, 1.1);
      for (const { trial, stim } of valid) {
        const pA = choiceProbabilityA(
          stim,
          { ...stage2Params, modelBasedWeight: OMEGA_GRID[i], inverseTemperature: TAU_GRID[j] },
          trial.timePressure,
        ).probA;
        const lik = trial.chosenKey === 'A' ? pA : 1 - pA;
        lp += Math.log(clamp(lik, 1e-6, 1 - 1e-6));
      }
      otLogW[idx] = lp;
      idx += 1;
    }
  }
  const maxOt = Math.max(...otLogW);
  const omegaMarg = new Array<number>(OMEGA_GRID.length).fill(0);
  const tauMarg = new Array<number>(TAU_GRID.length).fill(0);
  idx = 0;
  for (let i = 0; i < OMEGA_GRID.length; i += 1) {
    for (let j = 0; j < TAU_GRID.length; j += 1) {
      const w = Math.exp(otLogW[idx] - maxOt);
      omegaMarg[i] += w;
      tauMarg[j] += w;
      idx += 1;
    }
  }
  const modelBasedWeight = summarize1DPosterior(OMEGA_GRID, omegaMarg);
  const inverseTemperature = summarize1DPosterior(TAU_GRID, tauMarg);

  return {
    lossAversion,
    riskCurvature,
    ambiguityAversion,
    temporalDiscountK,
    controllabilityPremium,
    modelBasedWeight,
    inverseTemperature,
    trialCount: valid.length,
  };
}

export interface AdoRankedStimulus {
  stimulus: CalibrationStimulus;
  expectedInfoGainBits: number;
  predictiveProbA: number;
}

export function selectNextStimulusByADO(
  candidates: CalibrationStimulus[],
  completedStimulusIds: Set<string>,
  posterior: ValuationPosteriorResult,
): AdoRankedStimulus | null {
  const remaining = candidates.filter((stim) => !completedStimulusIds.has(stim.id));
  if (!remaining.length) return null;

  // Draw a compact quadrature ensemble of parameter particles from the current marginal posteriors
  const quantiles = [0.1, 0.3, 0.5, 0.7, 0.9];
  const pickQuantile = (curve: PosteriorCurvePoint[], q: number): number => {
    const total = curve.reduce((sum, pt) => sum + pt.density, 0) || 1;
    let acc = 0;
    for (const pt of curve) {
      acc += pt.density / total;
      if (acc >= q) return pt.x;
    }
    return curve[curve.length - 1]?.x ?? 1;
  };

  const particles: Array<Pick<
    LatentCognitiveVector,
    | 'lossAversion'
    | 'riskCurvature'
    | 'ambiguityAversion'
    | 'temporalDiscountK'
    | 'controllabilityPremium'
    | 'modelBasedWeight'
    | 'inverseTemperature'
  >> = [];

  for (const q1 of quantiles) {
    for (const q2 of [0.2, 0.5, 0.8]) {
      particles.push({
        lossAversion: pickQuantile(posterior.lossAversion.curve, q1),
        riskCurvature: pickQuantile(posterior.riskCurvature.curve, q2),
        ambiguityAversion: pickQuantile(posterior.ambiguityAversion.curve, 1 - q1),
        temporalDiscountK: pickQuantile(posterior.temporalDiscountK.curve, q1),
        controllabilityPremium: pickQuantile(posterior.controllabilityPremium.curve, q2),
        modelBasedWeight: pickQuantile(posterior.modelBasedWeight.curve, q1),
        inverseTemperature: posterior.inverseTemperature.mean,
      });
    }
  }

  let best: AdoRankedStimulus | null = null;
  for (const stim of remaining) {
    if (stim.paradigm === 'reversal_volatility') {
      const candidate: AdoRankedStimulus = {
        stimulus: stim,
        expectedInfoGainBits: 0.5,
        predictiveProbA: 0.5,
      };
      if (!best) best = candidate;
      continue;
    }
    const probs = particles.map((theta) => choiceProbabilityA(stim, theta).probA);
    const meanProb = probs.reduce((a, b) => a + b, 0) / probs.length;
    const meanCondEntropy = probs.reduce((acc, p) => acc + binaryEntropyBits(p), 0) / probs.length;
    const eig = Math.max(0, binaryEntropyBits(meanProb) - meanCondEntropy);
    const candidate: AdoRankedStimulus = {
      stimulus: stim,
      expectedInfoGainBits: round(eig, 4),
      predictiveProbA: round(meanProb, 4),
    };
    if (!best || candidate.expectedInfoGainBits > best.expectedInfoGainBits) {
      best = candidate;
    }
  }
  return best;
}
