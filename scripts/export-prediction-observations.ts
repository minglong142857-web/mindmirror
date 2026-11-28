import 'dotenv/config';
import { writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { prisma } from '../src/lib/db/prisma';

const usedItemsSchema = z.array(z.string());

async function main() {
  const args = process.argv.slice(2);
  const outputIndex = args.indexOf('--output');
  const outputPath = outputIndex >= 0 ? args[outputIndex + 1] : undefined;
  const evaluations = await prisma.predictionEvaluation.findMany({
    where: { prediction: { abstained: false } },
    orderBy: { createdAt: 'asc' },
    include: { prediction: true, decisionSample: true },
  });
  const corrections = await prisma.userCorrection.findMany({ where: { targetType: 'decision' }, select: { details: true } });
  const usedItemIds = Array.from(new Set(evaluations.flatMap((row) => usedItemsSchema.catch([]).parse(row.prediction.usedItemIds ?? []))));
  const evidenceLinks = usedItemIds.length ? await prisma.cognitiveItemEvidence.findMany({ where: { cognitiveItemId: { in: usedItemIds } }, select: { cognitiveItemId: true, evidenceId: true } }) : [];
  const evidenceByItem = new Map<string, string[]>();
  for (const link of evidenceLinks) evidenceByItem.set(link.cognitiveItemId, [...(evidenceByItem.get(link.cognitiveItemId) ?? []), link.evidenceId]);
  const observations = evaluations.map((row) => {
    const items = usedItemsSchema.catch([]).parse(row.prediction.usedItemIds ?? []);
    const evidenceIds = Array.from(new Set(items.flatMap((itemId) => evidenceByItem.get(itemId) ?? [])));
    return {
      id: row.predictionId,
      predictedChoice: row.prediction.choice,
      actualChoice: row.decisionSample.actualChoice,
      confidence: row.prediction.confidence,
      provenance: row.prediction.provenance,
      evidenceIds,
      corrected: corrections.some((correction) => correction.details.includes(row.predictionId)),
    };
  });
  const json = `${JSON.stringify(observations, null, 2)}\n`;
  if (outputPath) await writeFile(outputPath, json);
  else process.stdout.write(json);
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await prisma.$disconnect();
  process.exitCode = 1;
});
