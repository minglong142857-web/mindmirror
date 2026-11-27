export interface CorrectionMeasurement {
  beforeConfidence: number;
  afterCorrectionConfidence: number;
  laterConfidence?: number;
  expectedDirection: 'increase' | 'decrease';
  tolerance?: number;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const avg = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const moved = (before: number, after: number, direction: 'increase' | 'decrease', tolerance: number) => direction === 'increase' ? after - before > tolerance : before - after > tolerance;
const reversed = (before: number, after: number, direction: 'increase' | 'decrease', tolerance: number) => direction === 'increase' ? before - after > tolerance : after - before > tolerance;

export function measureCorrection(row: CorrectionMeasurement) {
  const tolerance = row.tolerance ?? 0.02;
  const before = clamp(row.beforeConfidence);
  const after = clamp(row.afterCorrectionConfidence);
  const later = row.laterConfidence === undefined ? undefined : clamp(row.laterConfidence);
  const adopted = moved(before, after, row.expectedDirection, tolerance);
  return {
    adopted,
    overcorrected: reversed(before, after, row.expectedDirection, tolerance),
    persisted: later === undefined ? null : moved(before, later, row.expectedDirection, tolerance),
    delta: Number((after - before).toFixed(6)),
    laterDelta: later === undefined ? null : Number((later - before).toFixed(6)),
  };
}

export function summarizeCorrectionEffectiveness(rows: CorrectionMeasurement[]) {
  const measured = rows.map(measureCorrection);
  return {
    count: rows.length,
    adoptionRate: avg(measured.map((row) => Number(row.adopted))),
    overcorrectionRate: avg(measured.map((row) => Number(row.overcorrected))),
    persistenceRate: avg(measured.flatMap((row) => row.persisted === null ? [] : [Number(row.persisted)])),
    meanDelta: avg(measured.map((row) => row.delta)),
    meanLaterDelta: avg(measured.flatMap((row) => row.laterDelta === null ? [] : [row.laterDelta])),
  };
}
