import type { CalibrationStimulus, CalibrationTrialObservation, PosteriorCurvePoint } from './types';
import { PRIOR_POPULATION_LATENT } from './types';
import { sigmoid } from './valuation-ado';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number, digits = 4): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function linspace(min: number, max: number, count: number): number[] {
  const step = (max - min) / Math.max(1, count - 1);
  return Array.from({ length: count }, (_, idx) => round(min + idx * step, 4));
}

export interface ReversalLearningFit {
  alphaPos: number;
  alphaPosCi95: [number, number];
  alphaNeg: number;
  alphaNegCi95: [number, number];
  confirmationAsymmetry: number;
  confirmationCi95: [number, number];
  volatilityAdaptation: number;
  volatilityCi95: [number, number];
  perseveration: number;
  perseverationCi95: [number, number];
  alphaPosCurve: PosteriorCurvePoint[];
  alphaNegCurve: PosteriorCurvePoint[];
  sampleSize: number;
}

const ALPHA_GRID = linspace(0.08, 0.92, 15);
const PI_GRID = linspace(-0.6, 1.4, 17);

/**
 * Fits asymmetric reinforcement/belief updating (Lefebvre & Palminteri 2017) +
 * choice stickiness/perseveration + post-reversal volatility adaptation (Behrens et al. 2007).
 */
export function fitReversalAndFlexibility(
  trials: CalibrationTrialObservation[],
  stimulusById: Map<string, CalibrationStimulus>,
): ReversalLearningFit {
  const seq = trials
    .filter((t) => t.paradigm === 'reversal_volatility')
    .map((trial) => {
      const stim = stimulusById.get(trial.stimulusId);
      const meta = stim?.reversalMeta;
      const defaultReward =
        trial.chosenKey === 'A'
          ? (meta?.rewardA ?? 1)
          : (meta?.rewardB ?? 0);
      const reward = trial.rewardOutcome ?? defaultReward;
      return {
        chosenKey: trial.chosenKey,
        reward: clamp(reward, 0, 1),
        blockPhase: meta?.blockPhase ?? 'pre_shift',
        optimalKey: meta?.optimalKey ?? 'A',
        trialIndex: meta?.trialIndex ?? 0,
      };
    })
    .sort((a, b) => a.trialIndex - b.trialIndex);

  const n = seq.length;
  if (n < 3) {
    return {
      alphaPos: PRIOR_POPULATION_LATENT.alphaPos,
      alphaPosCi95: [0.22, 0.76],
      alphaNeg: PRIOR_POPULATION_LATENT.alphaNeg,
      alphaNegCi95: [0.18, 0.72],
      confirmationAsymmetry: PRIOR_POPULATION_LATENT.confirmationAsymmetry,
      confirmationCi95: [-0.32, 0.44],
      volatilityAdaptation: PRIOR_POPULATION_LATENT.volatilityAdaptation,
      volatilityCi95: [0.20, 0.75],
      perseveration: PRIOR_POPULATION_LATENT.perseveration,
      perseverationCi95: [-0.25, 0.48],
      alphaPosCurve: ALPHA_GRID.map((x) => ({ x, density: round(Math.exp(-((x - 0.48) ** 2) / 0.08), 4) })),
      alphaNegCurve: ALPHA_GRID.map((x) => ({ x, density: round(Math.exp(-((x - 0.42) ** 2) / 0.08), 4) })),
      sampleSize: n,
    };
  }

  const beta = 4.2;
  const logWeights = new Float64Array(ALPHA_GRID.length * ALPHA_GRID.length * PI_GRID.length);
  let idx = 0;

  for (let i = 0; i < ALPHA_GRID.length; i += 1) {
    const aPos = ALPHA_GRID[i];
    for (let j = 0; j < ALPHA_GRID.length; j += 1) {
      const aNeg = ALPHA_GRID[j];
      for (let m = 0; m < PI_GRID.length; m += 1) {
        const pi = PI_GRID[m];
        let lp =
          -0.5 * ((aPos - 0.48) / 0.28) ** 2 +
          -0.5 * ((aNeg - 0.42) / 0.28) ** 2 +
          -0.5 * ((pi - 0.1) / 0.35) ** 2;

        let qA = 0.5;
        let qB = 0.5;
        let prevChoice: 'A' | 'B' | null = null;

        for (const step of seq) {
          const stick = prevChoice === null ? 0 : prevChoice === 'A' ? pi : -pi;
          const pA = sigmoid(beta * (qA - qB) + stick);
          const lik = step.chosenKey === 'A' ? pA : 1 - pA;
          lp += Math.log(clamp(lik, 1e-6, 1 - 1e-6));

          if (step.chosenKey === 'A') {
            const pe = step.reward - qA;
            qA += (pe >= 0 ? aPos : aNeg) * pe;
            const counterTarget = 1 - step.reward;
            qB += 0.35 * aNeg * (counterTarget - qB);
          } else {
            const pe = step.reward - qB;
            qB += (pe >= 0 ? aPos : aNeg) * pe;
            const counterTarget = 1 - step.reward;
            qA += 0.35 * aNeg * (counterTarget - qA);
          }
          prevChoice = step.chosenKey;
        }
        logWeights[idx] = lp;
        idx += 1;
      }
    }
  }

  const maxLog = Math.max(...logWeights);
  const posMarg = new Array<number>(ALPHA_GRID.length).fill(0);
  const negMarg = new Array<number>(ALPHA_GRID.length).fill(0);
  const piMarg = new Array<number>(PI_GRID.length).fill(0);
  let totalW = 0;
  let caiMean = 0;

  idx = 0;
  for (let i = 0; i < ALPHA_GRID.length; i += 1) {
    for (let j = 0; j < ALPHA_GRID.length; j += 1) {
      const cai = (ALPHA_GRID[i] - ALPHA_GRID[j]) / (ALPHA_GRID[i] + ALPHA_GRID[j]);
      for (let m = 0; m < PI_GRID.length; m += 1) {
        const w = Math.exp(logWeights[idx] - maxLog);
        posMarg[i] += w;
        negMarg[j] += w;
        piMarg[m] += w;
        totalW += w;
        caiMean += w * cai;
        idx += 1;
      }
    }
  }

  const summarize = (grid: number[], marg: number[]) => {
    const sum = marg.reduce((a, b) => a + b, 0) || 1;
    const probs = marg.map((w) => w / sum);
    const mean = grid.reduce((acc, g, k) => acc + g * probs[k], 0);
    let cdf = 0;
    let lo = grid[0];
    let hi = grid[grid.length - 1];
    let gotLo = false;
    let gotHi = false;
    for (let k = 0; k < grid.length; k += 1) {
      cdf += probs[k];
      if (!gotLo && cdf >= 0.025) {
        lo = grid[k];
        gotLo = true;
      }
      if (!gotHi && cdf >= 0.975) {
        hi = grid[k];
        gotHi = true;
      }
    }
    const maxP = Math.max(...probs, 1e-9);
    return {
      mean: round(mean, 3),
      ci95: [round(lo, 3), round(hi, 3)] as [number, number],
      curve: grid.map((x, k) => ({ x, density: round(probs[k] / maxP, 4) })),
    };
  };

  const posSum = summarize(ALPHA_GRID, posMarg);
  const negSum = summarize(ALPHA_GRID, negMarg);
  const piSum = summarize(PI_GRID, piMarg);
  const confirmationAsymmetry = round(caiMean / Math.max(1e-9, totalW), 3);

  // Volatility adaptation: how quickly post_shift choices switch to the new optimal action
  const postShift = seq.filter((s) => s.blockPhase === 'post_shift');
  let volatilityAdaptation: number;
  if (postShift.length >= 2) {
    let weightedHits = 0;
    let weightSum = 0;
    postShift.forEach((step, posIdx) => {
      // Early post-reversal adaptation carries higher weight
      const w = 1 / (1 + posIdx * 0.25);
      weightedHits += w * (step.chosenKey === step.optimalKey ? 1 : 0);
      weightSum += w;
    });
    const postRate = weightedHits / Math.max(1e-9, weightSum);
    volatilityAdaptation = clamp(0.55 * postRate + 0.45 * negSum.mean, 0.06, 0.94);
  } else {
    volatilityAdaptation = clamp(0.5 * posSum.mean + 0.5 * negSum.mean, 0.08, 0.92);
  }

  // Lose-stay streak detector separates true perseveration from single-trial noise filtering
  let loseStayOpportunities = 0;
  let consecutiveLossesOnSameArm = 0;
  let streakRepeats = 0;
  for (let t = 0; t < seq.length - 1; t += 1) {
    if (seq[t].reward < 0.5) {
      loseStayOpportunities += 1;
      consecutiveLossesOnSameArm += 1;
      if (seq[t + 1].chosenKey === seq[t].chosenKey && consecutiveLossesOnSameArm >= 2) {
        streakRepeats += 1;
      }
      if (seq[t + 1].chosenKey !== seq[t].chosenKey) {
        consecutiveLossesOnSameArm = 0;
      }
    } else {
      consecutiveLossesOnSameArm = 0;
    }
  }
  const streakBonus = loseStayOpportunities >= 2 ? (streakRepeats / Math.max(1, loseStayOpportunities - 1)) * 0.45 : 0;
  const perseverationCombined = clamp(0.65 * piSum.mean + streakBonus, -0.6, 0.95);

  const se = 0.26 / Math.sqrt(n);
  return {
    alphaPos: posSum.mean,
    alphaPosCi95: posSum.ci95,
    alphaNeg: negSum.mean,
    alphaNegCi95: negSum.ci95,
    confirmationAsymmetry,
    confirmationCi95: [
      round(clamp(confirmationAsymmetry - 1.96 * se, -0.95, 0.95), 3),
      round(clamp(confirmationAsymmetry + 1.96 * se, -0.95, 0.95), 3),
    ],
    volatilityAdaptation: round(volatilityAdaptation, 3),
    volatilityCi95: [
      round(clamp(volatilityAdaptation - 1.96 * se, 0.05, 0.95), 3),
      round(clamp(volatilityAdaptation + 1.96 * se, 0.05, 0.95), 3),
    ],
    perseveration: round(perseverationCombined, 3),
    perseverationCi95: [
      round(clamp(perseverationCombined - 1.96 * se, -0.6, 0.95), 3),
      round(clamp(perseverationCombined + 1.96 * se, -0.6, 0.95), 3),
    ],
    alphaPosCurve: posSum.curve,
    alphaNegCurve: negSum.curve,
    sampleSize: n,
  };
}
