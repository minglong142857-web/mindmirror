export interface PredictionForEvaluation { choice: string; reason: string; confidence: number }
export interface AnswerForEvaluation { choice: string; reason: string }

export function evaluatePrediction(prediction: PredictionForEvaluation, answer: AnswerForEvaluation) {
  const choiceCorrect = prediction.choice === answer.choice;
  const predicted = new Set(tokenize(prediction.reason));
  const actual = new Set(tokenize(answer.reason));
  const overlap = Array.from(predicted).filter((word) => actual.has(word)).length;
  const reasonScore = predicted.size === 0 || actual.size === 0
    ? 0
    : round((2 * overlap) / (predicted.size + actual.size));
  const confidence = Math.min(1, Math.max(0, prediction.confidence));
  return {
    choiceCorrect,
    reasonScore,
    calibrationError: round(Math.abs(confidence - Number(choiceCorrect))),
  };
}

function tokenize(text: string): string[] {
  const stopWords = new Set(['and', 'the', 'for', 'with', 'that', 'this', 'from']);
  const segments = new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text.toLocaleLowerCase());
  return Array.from(segments)
    .filter((segment) => segment.isWordLike)
    .map((segment) => segment.segment)
    .filter((word) => word.length > 1 && !stopWords.has(word));
}

function round(value: number): number {
  return Number(value.toFixed(6));
}
