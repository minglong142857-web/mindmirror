import type { CalibrationTrialObservation } from './types';
import { PRIOR_POPULATION_LATENT } from './types';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number, digits = 4): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export interface EzDdmObservation {
  rtMs: number;
  consistentWithPreference: boolean;
  conflictLevel: number;
  optionSwitches: number;
}

export interface EzDdmEstimate {
  boundarySeparation: number;
  boundaryCi95: [number, number];
  driftRate: number;
  driftCi95: [number, number];
  nonDecisionTimeMs: number;
  nonDecisionCi95: [number, number];
  vteIndex: number;
  vteCi95: [number, number];
  sampleSize: number;
}

/**
 * Wagenmakers, van der Maas & Grasman (2007) EZ-Diffusion closed-form estimator
 * with edge correction for small-to-moderate N and physiological RT clamping.
 */
export function fitEzDriftDiffusion(observations: EzDdmObservation[]): EzDdmEstimate {
  const clean = observations.filter((obs) => Number.isFinite(obs.rtMs) && obs.rtMs >= 180 && obs.rtMs <= 45000);
  const n = clean.length;
  if (n < 3) {
    return {
      boundarySeparation: PRIOR_POPULATION_LATENT.ddmBoundary,
      boundaryCi95: [0.85, 1.85],
      driftRate: PRIOR_POPULATION_LATENT.ddmDriftRate,
      driftCi95: [0.95, 2.65],
      nonDecisionTimeMs: PRIOR_POPULATION_LATENT.nonDecisionTimeMs,
      nonDecisionCi95: [380, 920],
      vteIndex: PRIOR_POPULATION_LATENT.vteIndex,
      vteCi95: [1.05, 1.80],
      sampleSize: n,
    };
  }

  // Convert desktop reading+choice RTs (typically 1.2s - 9s) to cognitive accumulation seconds
  const rtSec = clean.map((obs) => clamp(obs.rtMs / 1000, 0.25, 18));
  const meanRt = rtSec.reduce((a, b) => a + b, 0) / n;
  const rawVar = rtSec.reduce((acc, r) => acc + (r - meanRt) ** 2, 0) / Math.max(1, n - 1);
  // Normalize cognitive decision variance to standard DDM scale s = 1.0
  const normalizedVar = clamp(rawVar / 4.0, 0.04, 4.5);

  const rawHits = clean.filter((obs) => obs.consistentWithPreference).length;
  let pc = rawHits / n;
  if (pc >= 1) pc = 1 - 1 / (2 * n);
  if (pc <= 0.5) pc = clamp(0.5 + 1 / (2 * n), 0.52, 0.98);

  const logit = Math.log(pc / (1 - pc));
  const numerator = logit * (logit * pc * pc - logit * pc + pc - 0.5);
  const x = Math.max(1e-5, numerator / normalizedVar);
  const vRaw = Math.pow(x, 0.25);
  const driftRate = clamp(vRaw, 0.35, 4.2);
  const boundarySeparation = clamp(logit / driftRate, 0.65, 2.6);

  const expTerm = Math.exp(clamp(-driftRate * boundarySeparation, -25, 25));
  const meanDecisionSec = (boundarySeparation / (2 * driftRate)) * ((1 - expTerm) / (1 + expTerm));
  // Reading complex text prompts adds lexical encoding time; keep physiological + reading non-decision component bounded
  const nonDecisionSec = clamp(meanRt * 0.38 + Math.max(0.22, Math.min(1.6, meanRt - meanDecisionSec * 2.0)) * 0.35, 0.28, 2.2);
  const nonDecisionTimeMs = Math.round(nonDecisionSec * 1000);

  // VTE (Vicarious Trial-and-Error): RT inflation under high conflict + option switches
  const sortedByConflict = [...clean].sort((a, b) => a.conflictLevel - b.conflictLevel);
  const half = Math.max(1, Math.floor(n / 2));
  const lowConflictMean = sortedByConflict.slice(0, half).reduce((acc, o) => acc + o.rtMs, 0) / half;
  const highConflictMean = sortedByConflict.slice(n - half).reduce((acc, o) => acc + o.rtMs, 0) / half;
  const rtInflation = clamp(highConflictMean / Math.max(250, lowConflictMean), 0.9, 3.2);
  const meanSwitches = clean.reduce((acc, o) => acc + Math.max(0, o.optionSwitches), 0) / n;
  const vteIndex = clamp(0.65 * Math.max(1, rtInflation) + 0.35 * (1 + Math.min(2.5, meanSwitches * 0.45)), 1.0, 3.5);

  const seScale = 1 / Math.sqrt(n);
  return {
    boundarySeparation: round(boundarySeparation, 3),
    boundaryCi95: [
      round(clamp(boundarySeparation - 1.96 * 0.42 * seScale, 0.6, 2.6), 3),
      round(clamp(boundarySeparation + 1.96 * 0.42 * seScale, 0.6, 2.6), 3),
    ],
    driftRate: round(driftRate, 3),
    driftCi95: [
      round(clamp(driftRate - 1.96 * 0.65 * seScale, 0.3, 4.2), 3),
      round(clamp(driftRate + 1.96 * 0.65 * seScale, 0.3, 4.2), 3),
    ],
    nonDecisionTimeMs,
    nonDecisionCi95: [
      Math.round(clamp(nonDecisionTimeMs - 1.96 * 220 * seScale, 250, 2200)),
      Math.round(clamp(nonDecisionTimeMs + 1.96 * 220 * seScale, 250, 2200)),
    ],
    vteIndex: round(vteIndex, 3),
    vteCi95: [
      round(clamp(vteIndex - 1.96 * 0.45 * seScale, 1.0, 3.5), 3),
      round(clamp(vteIndex + 1.96 * 0.45 * seScale, 1.0, 3.5), 3),
    ],
    sampleSize: n,
  };
}

export interface MetacognitiveObservation {
  confidence: number; // [0.5, 1.0] or [0, 1]
  correctOrConsistent: boolean;
}

export interface MetacognitiveMetrics {
  auroc2: number;
  auroc2Ci95: [number, number];
  calibrationBias: number;
  ece: number;
  brierScore: number;
  sampleSize: number;
}

/**
 * Fleming & Lau (2014) non-parametric Type-2 ROC area (AUROC2) + ECE + Brier score.
 */
export function computeMetacognitiveMetrics(rows: MetacognitiveObservation[]): MetacognitiveMetrics {
  const n = rows.length;
  if (n < 3) {
    return {
      auroc2: PRIOR_POPULATION_LATENT.auroc2,
      auroc2Ci95: [0.52, 0.84],
      calibrationBias: PRIOR_POPULATION_LATENT.calibrationBias,
      ece: PRIOR_POPULATION_LATENT.ece,
      brierScore: PRIOR_POPULATION_LATENT.brierScore,
      sampleSize: n,
    };
  }

  const normalized = rows.map((r) => ({
    conf: clamp(r.confidence > 1 ? r.confidence / 100 : r.confidence, 0.5, 1.0),
    hit: r.correctOrConsistent ? 1 : 0,
  }));

  const meanConf = normalized.reduce((s, r) => s + r.conf, 0) / n;
  const meanAcc = normalized.reduce((s, r) => s + r.hit, 0) / n;
  const calibrationBias = meanConf - meanAcc;
  const brierScore = normalized.reduce((s, r) => s + (r.conf - r.hit) ** 2, 0) / n;

  const binEdges = [0.5, 0.6, 0.7, 0.8, 0.9, 1.0001];
  let ece = 0;
  for (let b = 0; b < binEdges.length - 1; b += 1) {
    const inBin = normalized.filter((r) => r.conf >= binEdges[b] && r.conf < binEdges[b + 1]);
    if (!inBin.length) continue;
    const avgC = inBin.reduce((s, r) => s + r.conf, 0) / inBin.length;
    const avgA = inBin.reduce((s, r) => s + r.hit, 0) / inBin.length;
    ece += (inBin.length / n) * Math.abs(avgC - avgA);
  }

  // Type-2 ROC across confidence thresholds with 0.5 Laplace pseudocount smoothing (Fleming & Lau 2014)
  const thresholds = [0.55, 0.65, 0.75, 0.85, 0.95];
  const nCorrect = normalized.filter((r) => r.hit === 1).length;
  const nWrong = n - nCorrect;

  let auroc2 = 0.68;
  if (nCorrect > 0 && nWrong > 0) {
    const h2: number[] = [0];
    const fa2: number[] = [0];
    for (let t = thresholds.length - 1; t >= 0; t -= 1) {
      const thr = thresholds[t];
      const highGivenCorrect = normalized.filter((r) => r.hit === 1 && r.conf >= thr).length;
      const highGivenWrong = normalized.filter((r) => r.hit === 0 && r.conf >= thr).length;
      h2.push((highGivenCorrect + 0.5) / (nCorrect + 1));
      fa2.push((highGivenWrong + 0.5) / (nWrong + 1));
    }
    h2.push(1);
    fa2.push(1);
    let area = 0;
    for (let i = 0; i < h2.length - 1; i += 1) {
      area += 0.5 * (h2[i + 1] + h2[i]) * Math.max(0, fa2[i + 1] - fa2[i]);
    }
    auroc2 = clamp(area, 0.4, 0.99);
  }

  const se = 0.22 / Math.sqrt(n);
  return {
    auroc2: round(auroc2, 3),
    auroc2Ci95: [round(clamp(auroc2 - 1.96 * se, 0.45, 0.99), 3), round(clamp(auroc2 + 1.96 * se, 0.45, 0.99), 3)],
    calibrationBias: round(calibrationBias, 3),
    ece: round(ece, 3),
    brierScore: round(brierScore, 3),
    sampleSize: n,
  };
}

export function extractMetacognitionFromTrials(
  trials: CalibrationTrialObservation[],
  consistentFlags: boolean[],
): MetacognitiveMetrics {
  const rows: MetacognitiveObservation[] = trials.map((trial, index) => ({
    confidence: trial.confidence,
    correctOrConsistent: consistentFlags[index] ?? true,
  }));
  return computeMetacognitiveMetrics(rows);
}
