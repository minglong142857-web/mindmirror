export interface EvaluationMetricInput {
  choiceCorrect: boolean;
  reasonScore: number;
  calibrationError: number;
  scopeMistake?: boolean;
}

export function aggregateMetrics(input: {
  evaluations: EvaluationMetricInput[];
  correctionCount: number;
  evaluatedCount: number;
}) {
  const rows = input.evaluations;
  const average = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  const scopeRows = rows.filter((row) => row.scopeMistake !== undefined);
  const correctionDenominator = Math.max(0, input.evaluatedCount);
  return {
    choiceAccuracy: average(rows.map((row) => Number(row.choiceCorrect))),
    reasonScore: average(rows.map((row) => row.reasonScore)),
    calibrationError: average(rows.map((row) => row.calibrationError)),
    correctionRate: correctionDenominator ? Math.min(1, Math.max(0, input.correctionCount / correctionDenominator)) : null,
    scopeMistakeRate: scopeRows.length ? scopeRows.filter((row) => row.scopeMistake).length / scopeRows.length : null,
    evaluationCount: rows.length,
    correctionDenominator,
  };
}
