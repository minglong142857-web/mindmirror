/**
 * Four-arm ablation benchmark for the unified dual-layer twin (M18).
 *
 * Fully deterministic and offline: no LLM calls, no database. For every sealed
 * scenario in evals/fixtures/unified-twin-ablation.fixture.json we simulate four
 * arms through the SAME five-stage twin engine:
 *
 *   arm0 base        — HOMO_ECONOMICUS_LATENT, no rules, no episodic memory
 *   arm1 phenotype   — the persona's own latent vector, no rules
 *   arm2 rulesOnly   — PRIOR_POPULATION_LATENT + the persona's canonical rules
 *   arm3 unified     — the persona's latent vector + the persona's canonical rules
 *
 * The scientific questions:
 *   V1  unified beats the default rational baseline overall (the twin is personal)
 *   V2  unified beats pure phenotype IN-DOMAIN (rules add value where rules exist)
 *   V3  negation-exception subset accuracy is high (the M18 polarity gate works)
 *   V4  temptation-veto subset: unified holds red lines where pure phenotype folds
 *   V5  out-of-domain: unified choices are IDENTICAL to pure phenotype choices
 *       (canonical rules never contaminate domains they do not cover)
 *
 * S4 expected keys are the persona-phenotype ground truth: the synthetic persona
 * IS its latent vector, so out-of-domain correctness means agreement with it.
 * S4 therefore measures non-contamination, not independent accuracy.
 *
 * Usage: npm run eval:unified-twin
 * Exit code is non-zero when any core verdict fails, so the benchmark is a gate.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  HOMO_ECONOMICUS_LATENT,
  PRIOR_POPULATION_LATENT,
  matchCanonicalRulesForScenario,
  simulateFiveStageTwinDecision,
  type CanonicalRuleSummary,
  type LatentCognitiveVector,
  type StructuredOptionSpec,
} from '../core/neuro-cognition';

interface FixtureScenario {
  id: string;
  subset: 'in_domain_primary' | 'in_domain_negation_exception' | 'in_domain_temptation_veto' | 'out_of_domain_novel';
  title: string;
  prompt: string;
  options: [StructuredOptionSpec, StructuredOptionSpec];
  expectedKey: 'A' | 'B' | 'PHENOTYPE_COMPUTED';
  rationale: string;
  expectExceptionActivation?: 'active' | 'inactive';
}

interface FixtureSubject {
  id: string;
  description: string;
  latent: LatentCognitiveVector;
  rules: CanonicalRuleSummary[];
}

interface Fixture {
  version: number;
  subjects: FixtureSubject[];
  scenarios: FixtureScenario[];
}

type ArmId = 'arm0_base' | 'arm1_phenotype' | 'arm2_rulesOnly' | 'arm3_unified';
const ARMS: ArmId[] = ['arm0_base', 'arm1_phenotype', 'arm2_rulesOnly', 'arm3_unified'];

const fixturePath = join(__dirname, '..', 'evals', 'fixtures', 'unified-twin-ablation.fixture.json');
const fixture = JSON.parse(readFileSync(fixturePath, 'utf8')) as Fixture;

interface RowResult {
  scenarioId: string;
  subset: FixtureScenario['subset'];
  subjectId: string;
  expectedKey: 'A' | 'B';
  arms: Record<ArmId, {
    chosenKey: 'A' | 'B';
    correct: boolean;
    drivingSource: string;
    rulePullDeltaA: number | null;
    constraintMode: string | null;
  }>;
}

const rows: RowResult[] = [];
const failures: string[] = [];

for (const subject of fixture.subjects) {
  const subjectScenarios = fixture.scenarios.filter((s) => s.id.startsWith(subject.id.replace('persona-', '') + '-'));
  for (const scenario of subjectScenarios) {
    const scenarioText = `${scenario.title} ${scenario.prompt}`;
    const matches = matchCanonicalRulesForScenario(scenarioText, subject.rules, 3);

    function simulate(arm: ArmId) {
      const latent =
        arm === 'arm0_base' ? HOMO_ECONOMICUS_LATENT
          : arm === 'arm1_phenotype' ? subject.latent
            : arm === 'arm2_rulesOnly' ? PRIOR_POPULATION_LATENT
              : subject.latent;
      const rules = arm === 'arm2_rulesOnly' || arm === 'arm3_unified' ? matches : [];
      return simulateFiveStageTwinDecision({
        title: scenario.title,
        prompt: scenario.prompt,
        options: scenario.options,
        latent,
        episodicCases: [],
        canonicalRules: rules,
        calibrationSampleCount: 12,
        timePressure: false,
      });
    }

    const traces = Object.fromEntries(ARMS.map((arm) => [arm, simulate(arm)])) as Record<ArmId, ReturnType<typeof simulate>>;

    // Resolve phenotype-computed ground truth for out-of-domain scenarios.
    let expectedKey: 'A' | 'B';
    if (scenario.expectedKey === 'PHENOTYPE_COMPUTED') {
      expectedKey = traces.arm1_phenotype.stage3Valuation.twinChosenKey;
    } else {
      expectedKey = scenario.expectedKey;
    }

    const arms = Object.fromEntries(
      ARMS.map((arm) => {
        const trace = traces[arm];
        const chosenKey = trace.stage3Valuation.twinChosenKey;
        return [arm, {
          chosenKey,
          correct: chosenKey === expectedKey,
          drivingSource: trace.stage3Valuation.drivingSource ?? 'phenotype',
          rulePullDeltaA: trace.stage3Valuation.rulePull?.deltaA ?? null,
          constraintMode: trace.stage3Valuation.rulePull?.constraintMode ?? null,
        }];
      }),
    ) as RowResult['arms'];

    rows.push({ scenarioId: scenario.id, subset: scenario.subset, subjectId: subject.id, expectedKey, arms });
  }
}

function accuracy(rowsSubset: RowResult[], arm: ArmId): number | null {
  if (!rowsSubset.length) return null;
  return rowsSubset.filter((row) => row.arms[arm].correct).length / rowsSubset.length;
}

function pct(value: number | null): string {
  return value === null ? '—' : `${(value * 100).toFixed(1)}%`;
}

const subsets: FixtureScenario['subset'][] = ['in_domain_primary', 'in_domain_negation_exception', 'in_domain_temptation_veto', 'out_of_domain_novel'];
const subsetRows = Object.fromEntries(subsets.map((subset) => [subset, rows.filter((row) => row.subset === subset)]));

const summary = {
  generatedAt: new Date().toISOString(),
  fixtureVersion: fixture.version,
  scenarioCount: rows.length,
  perArmOverall: Object.fromEntries(ARMS.map((arm) => [arm, accuracy(rows, arm)])),
  perSubset: Object.fromEntries(
    subsets.map((subset) => [
      subset,
      Object.fromEntries(ARMS.map((arm) => [arm, accuracy(subsetRows[subset], arm)])),
    ]),
  ),
};

// --- Verdicts ---
const overallUnified = accuracy(rows, 'arm3_unified') ?? 0;
const overallBase = accuracy(rows, 'arm0_base') ?? 0;

const inDomainRows = rows.filter((row) => row.subset !== 'out_of_domain_novel');
const inDomainUnified = accuracy(inDomainRows, 'arm3_unified') ?? 0;
const inDomainPhenotype = accuracy(inDomainRows, 'arm1_phenotype') ?? 0;
const inDomainRulesOnly = accuracy(inDomainRows, 'arm2_rulesOnly') ?? 0;

const negationUnified = accuracy(subsetRows.in_domain_negation_exception, 'arm3_unified') ?? 0;
const negationBase = accuracy(subsetRows.in_domain_negation_exception, 'arm0_base') ?? 0;
const vetoUnified = accuracy(subsetRows.in_domain_temptation_veto, 'arm3_unified') ?? 0;
const vetoPhenotype = accuracy(subsetRows.in_domain_temptation_veto, 'arm1_phenotype') ?? 1;

// V5 non-contamination: unified and pure-phenotype choices must be identical out-of-domain.
const outOfDomainAgreementRows = subsetRows.out_of_domain_novel;
const agreementCount = outOfDomainAgreementRows.filter(
  (row) => row.arms.arm3_unified.chosenKey === row.arms.arm1_phenotype.chosenKey,
).length;
const outOfDomainAgreement = outOfDomainAgreementRows.length ? agreementCount / outOfDomainAgreementRows.length : 1;

const verdicts: Array<{ id: string; pass: boolean; detail: string }> = [
  {
    id: 'V1_unified_beats_default_baseline',
    pass: overallUnified > overallBase,
    detail: `unified overall ${pct(overallUnified)} vs base ${pct(overallBase)}`,
  },
  {
    id: 'V2_rules_add_value_in_domain',
    pass: inDomainUnified > inDomainPhenotype,
    detail: `in-domain unified ${pct(inDomainUnified)} vs pure phenotype ${pct(inDomainPhenotype)} (rules-only ${pct(inDomainRulesOnly)})`,
  },
  {
    id: 'V3_negation_gate_accuracy',
    pass: negationUnified >= 0.75,
    detail: `negation-exception unified ${pct(negationUnified)} (base ${pct(negationBase)}), threshold 75%`,
  },
  {
    id: 'V4_hard_veto_holds_where_phenotype_folds',
    pass: vetoUnified >= 0.9 && vetoUnified > vetoPhenotype,
    detail: `temptation-veto unified ${pct(vetoUnified)} vs pure phenotype ${pct(vetoPhenotype)}`,
  },
  {
    id: 'V5_out_of_domain_non_contamination',
    pass: outOfDomainAgreement === 1,
    detail: `unified≡phenotype choice agreement out-of-domain ${pct(outOfDomainAgreement)}, must be 100%`,
  },
];

for (const verdict of verdicts) {
  if (!verdict.pass) failures.push(`${verdict.id}: ${verdict.detail}`);
}

const report = {
  ...summary,
  inDomain: {
    unified: inDomainUnified,
    phenotype: inDomainPhenotype,
    rulesOnly: inDomainRulesOnly,
  },
  outOfDomainAgreement,
  verdicts,
  rows,
};

const outPath = join(__dirname, '..', 'evals', 'baselines', 'unified-twin-ablation-2026-11-30.json');
writeFileSync(outPath, JSON.stringify(report, null, 2));

console.log('=== Unified dual-layer twin four-arm ablation (deterministic, offline) ===');
console.log(`scenarios: ${rows.length} (6 personas × 8), report written to ${outPath}\n`);
console.log('overall accuracy by arm:');
for (const arm of ARMS) {
  console.log(`  ${arm.padEnd(16)} ${pct(accuracy(rows, arm))}`);
}
console.log('\nper-subset accuracy:');
for (const subset of subsets) {
  console.log(`  ${subset}`);
  for (const arm of ARMS) {
    console.log(`    ${arm.padEnd(16)} ${pct(accuracy(subsetRows[subset], arm))}`);
  }
}
console.log('\nverdicts:');
for (const verdict of verdicts) {
  console.log(`  [${verdict.pass ? 'PASS' : 'FAIL'}] ${verdict.id} — ${verdict.detail}`);
}
if (failures.length) {
  console.error(`\n${failures.length} verdict(s) failed.`);
  process.exit(1);
}
console.log('\nall verdicts passed.');
