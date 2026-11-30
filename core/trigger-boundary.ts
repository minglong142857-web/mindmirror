export interface TriggerChecklist {
  affectedPartyPresent: boolean;
  affectedPartyComplianceInterest: boolean;
}

export function isStakeholderExceptionRule(text: string): boolean {
  // This guard is scoped to compliance/institutional-risk stakeholder exceptions.
  // An ordinary mention of stakeholders or affected people is not sufficient:
  // many behavioral rules concern stakeholders without invoking compliance or institutional risk.
  return /compliance|regulated|institutional|procurement|buyer|security-conscious|合规|监管|机构|采购|买方/i.test(text);
}

export function stakeholderExceptionBlocked(rule: string, triggerConditions: string, checklist: TriggerChecklist): boolean {
  void triggerConditions;
  return isStakeholderExceptionRule(rule) && !(checklist.affectedPartyPresent && checklist.affectedPartyComplianceInterest);
}

export function scenarioEvidenceVerbatim(evidence: string, scenarioPrompt: string): boolean {
  const parts = evidence.split('|').map((part) => part.trim()).filter((part) => part.length > 0);
  return parts.length > 0 && parts.every((part) => scenarioPrompt.includes(part));
}

export type TriggerVerdict = 'supported' | 'contradicted' | 'insufficient_evidence';
export interface TriggerFieldVerification {
  verdict: TriggerVerdict;
  evidence: string;
  rationale: string;
}
export type ChainValidity = 'valid' | 'invalid' | 'unsupported_leap';
export interface InferenceChainAssessment {
  mode: 'direct_evidence' | 'inference_chain';
  chainValidity?: ChainValidity;
  chainReasoning?: string;
}
export interface TriggerVerification {
  affectedParty: TriggerFieldVerification;
  complianceInterest: TriggerFieldVerification;
  pollutionDetected: boolean;
  inferenceChainAssessment?: InferenceChainAssessment;
}
export type TriggerFusionOutcome = 'not-applicable' | 'exception-allowed' | 'exception-blocked' | 'insufficient-evidence';

export function fuseTriggerVerification(verification: TriggerVerification, options: { explicitEvidenceInvalid?: boolean } = {}): TriggerFusionOutcome {
  if (verification.pollutionDetected || options.explicitEvidenceInvalid) return 'exception-blocked';
  if (verification.affectedParty.verdict === 'contradicted' || verification.complianceInterest.verdict === 'contradicted') return 'exception-blocked';
  if (verification.affectedParty.verdict === 'supported' && verification.complianceInterest.verdict === 'supported') return 'exception-allowed';
  return 'insufficient-evidence';
}

export function anyScenarioEvidenceVerbatim(evidence: string, scenarioPrompt: string): boolean {
  return evidence.split('|').map((part) => part.trim()).some((part) => part.length > 0 && scenarioPrompt.includes(part));
}

export type PollutionSeverity = 'blocking' | 'warning' | 'none';

export function assessPollutionSeverity(verification: TriggerVerification, anyVerbatimScenarioEvidence: boolean): PollutionSeverity {
  if (!verification.pollutionDetected) return 'none';
  return anyVerbatimScenarioEvidence ? 'warning' : 'blocking';
}

export interface TriggerFusionResult {
  outcome: TriggerFusionOutcome;
  confidencePenalty: number;
  reason: string;
}

export function fuseTriggerVerificationWithSeverity(verification: TriggerVerification, options: { anyVerbatimScenarioEvidence: boolean; explicitEvidenceInvalid?: boolean }): TriggerFusionResult {
  const piiHaystack = [verification.affectedParty.evidence, verification.complianceInterest.evidence, verification.inferenceChainAssessment?.chainReasoning ?? ''].join('\n');
  if (containsPersonalIdentifiers(piiHaystack)) return { outcome: 'exception-blocked', confidencePenalty: 0, reason: 'personal-identifier-detected' };
  const severity = assessPollutionSeverity(verification, options.anyVerbatimScenarioEvidence);
  const anyContradicted = verification.affectedParty.verdict === 'contradicted' || verification.complianceInterest.verdict === 'contradicted';
  const allSupported = verification.affectedParty.verdict === 'supported' && verification.complianceInterest.verdict === 'supported';
  if (options.explicitEvidenceInvalid) return { outcome: 'exception-blocked', confidencePenalty: 0, reason: 'explicit-evidence-not-verbatim' };
  if (severity === 'blocking') return { outcome: 'exception-blocked', confidencePenalty: 0, reason: 'pure-fabrication' };
  if (anyContradicted) {
    return severity === 'warning'
      ? { outcome: 'exception-blocked', confidencePenalty: 0.7, reason: 'contradicted-despite-valid-evidence' }
      : { outcome: 'exception-blocked', confidencePenalty: 0, reason: 'contradicted' };
  }
  if (allSupported) {
    return severity === 'warning'
      ? { outcome: 'exception-allowed', confidencePenalty: 0.7, reason: 'supported-with-contamination' }
      : { outcome: 'exception-allowed', confidencePenalty: 1, reason: 'supported' };
  }
  const chainValidity = verification.inferenceChainAssessment?.chainValidity;
  if (chainValidity === 'invalid') return { outcome: 'exception-blocked', confidencePenalty: 0, reason: 'inference-chain-invalid' };
  if (chainValidity === 'unsupported_leap') return { outcome: 'exception-blocked', confidencePenalty: 0, reason: 'inference-chain-unsupported-leap' };
  if (chainValidity === 'valid' && verification.inferenceChainAssessment?.mode === 'inference_chain') {
    const base = severity === 'warning' ? 0.7 : 1;
    return { outcome: 'exception-allowed', confidencePenalty: 0.8 * base, reason: 'inference-chain-valid' };
  }
  return { outcome: 'insufficient-evidence', confidencePenalty: severity === 'warning' ? 0.7 : 0, reason: 'insufficient-evidence' };
}

export function sanitizeScenarioEvidence(evidence: string, scenarioPrompt: string): string {
  return evidence.split('|').map((part) => part.trim()).filter((part) => part.length > 0 && scenarioPrompt.includes(part)).join(' | ');
}

const PII_PATTERN = /[\w.+-]+@[\w-]+\.[\w.]+|\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b|\b\d{15,18}\b|employee\s+id|student\s+id|patient\s+id|病历|学号|工号|身份证/i;

export function containsPersonalIdentifiers(text: string): boolean {
  return PII_PATTERN.test(text);
}
