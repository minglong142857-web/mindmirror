export type PhenotypeDomain =
  | 'valuation'
  | 'dynamics'
  | 'flexibility'
  | 'metacognition'
  | 'twin_fidelity';

export type ParadigmId =
  | 'risk_loss_ambiguity'
  | 'intertemporal_control'
  | 'dual_system_conflict'
  | 'reversal_volatility';

export type PresentationMode = 'narrative' | 'laboratory';

export interface PosteriorCurvePoint {
  x: number;
  density: number;
}

export interface ParameterMetric {
  id: string;
  symbol: string;
  nameZh: string;
  nameEn: string;
  domain: PhenotypeDomain;
  value: number;
  displayValue: string;
  ci95: [number, number];
  normRange: [number, number];
  scaleMin: number;
  scaleMax: number;
  unit: string;
  sampleSize: number;
  paradigmSource: string;
  interpretationZh: string;
  posteriorCurve?: PosteriorCurvePoint[];
}

export interface LatentCognitiveVector {
  lossAversion: number;
  riskCurvature: number;
  ambiguityAversion: number;
  temporalDiscountK: number;
  valueHalfLifeDays: number;
  controllabilityPremium: number;
  inverseTemperature: number;
  modelBasedWeight: number;
  ddmBoundary: number;
  ddmDriftRate: number;
  nonDecisionTimeMs: number;
  vteIndex: number;
  alphaPos: number;
  alphaNeg: number;
  confirmationAsymmetry: number;
  volatilityAdaptation: number;
  perseveration: number;
  auroc2: number;
  calibrationBias: number;
  ece: number;
  brierScore: number;
  conclusionFirstIndex: number;
  epistemicHedgingDensity: number;
  informationCompression: number;
  pragmaticDirectness: number;
}

export interface StructuredOptionSpec {
  key: 'A' | 'B';
  labelNarrative: string;
  labelLaboratory: string;
  gain: number;
  probGain: number;
  loss: number;
  probLoss: number;
  ambiguity: number;
  delayDays: number;
  reversibility: number;
  sys1Cue: number;
}

export interface CalibrationStimulus {
  id: string;
  paradigm: ParadigmId;
  timeLimitSec?: number;
  narrative: {
    title: string;
    context: string;
    prompt: string;
  };
  laboratory: {
    title: string;
    context: string;
    prompt: string;
  };
  options: [StructuredOptionSpec, StructuredOptionSpec];
  reversalMeta?: {
    trialIndex: number;
    blockPhase: 'pre_shift' | 'post_shift';
    optimalKey: 'A' | 'B';
    rewardA: number;
    rewardB: number;
  };
}

export interface CalibrationTrialObservation {
  stimulusId: string;
  paradigm: ParadigmId;
  chosenKey: 'A' | 'B';
  rtMs: number;
  optionSwitches: number;
  confidence: number;
  rewardOutcome?: number | null;
  timePressure?: boolean;
  createdAt?: string;
}

export interface EpisodicCaseRecord {
  id: string;
  title: string;
  context: string;
  chosenAction: string;
  rejectedAlternative?: string;
  outcomeValence: number;
  rationale: string;
  tags: string[];
  sourceType: 'duel_correction' | 'corpus_import' | 'interview' | 'shadow_edit' | 'seed';
  createdAt?: string;
}

export interface TwinFidelitySummary {
  twinFidelityScore: number;
  twinAccuracy: number | null;
  baseAiAccuracy: number | null;
  netLift: number | null;
  idiosyncraticAccuracy: number | null;
  idiosyncraticCount: number;
  conflictCorrelation: number | null;
  brierTwin: number | null;
  brierBase: number | null;
  evaluatedDuelCount: number;
}

export interface NeuroCognitiveDossier {
  generatedAt: string;
  totalCalibrationTrials: number;
  corpusSampleCount: number;
  episodicCaseCount: number;
  latent: LatentCognitiveVector;
  twinFidelity: TwinFidelitySummary;
  metrics: ParameterMetric[];
  cognitiveSignatureSummaryZh: string;
}

export const HOMO_ECONOMICUS_LATENT: LatentCognitiveVector = {
  lossAversion: 1.0,
  riskCurvature: 1.0,
  ambiguityAversion: 0.0,
  temporalDiscountK: 0.008,
  valueHalfLifeDays: 125,
  controllabilityPremium: 0.08,
  inverseTemperature: 4.0,
  modelBasedWeight: 0.9,
  ddmBoundary: 1.3,
  ddmDriftRate: 2.0,
  nonDecisionTimeMs: 550,
  vteIndex: 1.15,
  alphaPos: 0.5,
  alphaNeg: 0.5,
  confirmationAsymmetry: 0.0,
  volatilityAdaptation: 0.5,
  perseveration: 0.0,
  auroc2: 0.72,
  calibrationBias: 0.0,
  ece: 0.05,
  brierScore: 0.18,
  conclusionFirstIndex: 55,
  epistemicHedgingDensity: 45,
  informationCompression: 55,
  pragmaticDirectness: 50,
};

export const PRIOR_POPULATION_LATENT: LatentCognitiveVector = {
  lossAversion: 1.95,
  riskCurvature: 0.88,
  ambiguityAversion: 0.42,
  temporalDiscountK: 0.032,
  valueHalfLifeDays: 31,
  controllabilityPremium: 0.38,
  inverseTemperature: 2.6,
  modelBasedWeight: 0.58,
  ddmBoundary: 1.28,
  ddmDriftRate: 1.75,
  nonDecisionTimeMs: 620,
  vteIndex: 1.32,
  alphaPos: 0.48,
  alphaNeg: 0.42,
  confirmationAsymmetry: 0.07,
  volatilityAdaptation: 0.45,
  perseveration: 0.12,
  auroc2: 0.68,
  calibrationBias: 0.04,
  ece: 0.09,
  brierScore: 0.21,
  conclusionFirstIndex: 62,
  epistemicHedgingDensity: 40,
  informationCompression: 60,
  pragmaticDirectness: 58,
};
