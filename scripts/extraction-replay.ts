import 'dotenv/config';
import { runStructured, getProvider } from '../src/lib/services/shared';
import { extractionSchema } from '../src/lib/llm/schemas';

const correctionText = 'User correction: small verified parser benchmark. Why: the interview did not yet contain my exception for compliance-minded institutional buyers. Evidence: new user correction: compliance-minded institutional stakeholders require verified evidence first';

async function main() {
  const provider = getProvider();
  const reps = Number(process.env.REPS ?? 10);
  let total = 0, excPresent = 0, excFirst = 0, multi = 0;
  for (let i = 0; i < reps; i++) {
    const r = await runStructured(provider, 'extraction', { text: correctionText, context: { scope: 'human trial correction', sensitivity: 'low' }, priorEvidence: '' }, extractionSchema);
    total++;
    const idx = r.hypotheses.findIndex((h: { claim?: string }) => /compliance/i.test(h.claim ?? ''));
    if (r.hypotheses.length > 1) multi++;
    if (idx >= 0) excPresent++;
    if (idx === 0) excFirst++;
    console.log(`rep${i}: n=${r.hypotheses.length} excIdx=${idx} claims=[${r.hypotheses.map((h: { claim?: string }) => (h.claim ?? '').slice(0, 50)).join(' | ')}]`);
  }
  console.log(`TOTAL: exception present ${excPresent}/${total}, ranked-first ${excFirst}/${total}, multi-hypothesis ${multi}/${total}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
