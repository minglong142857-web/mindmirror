import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { summarizeByProvenance, summarizePredictionQuality } from '../core/prediction-quality';

const observationSchema = z.object({
  id: z.string().optional(),
  predictedChoice: z.string().min(1),
  actualChoice: z.string().min(1),
  confidence: z.number().min(0).max(1),
  provenance: z.string().optional(),
  evidenceIds: z.array(z.string()).optional(),
  corrected: z.boolean().optional(),
});

async function main() {
  const inputPath = process.argv[2] ?? 'evals/fixtures/prediction-quality.fixture.json';
  const rows = z.array(observationSchema).parse(JSON.parse(await readFile(inputPath, 'utf8')));
  const report = {
    inputPath,
    generatedAt: new Date().toISOString(),
    overall: summarizePredictionQuality(rows),
    byProvenance: summarizeByProvenance(rows),
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
