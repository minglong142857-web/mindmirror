export interface TriggerChecklist {
  affectedPartyPresent: boolean;
  affectedPartyComplianceInterest: boolean;
}

export function isStakeholderExceptionRule(text: string): boolean {
  return /compliance|regulated|institutional|procurement|buyer|stakeholder|security-conscious|合规|监管|机构|采购|买方|利益相关/i.test(text);
}

export function stakeholderExceptionBlocked(rule: string, triggerConditions: string, checklist: TriggerChecklist): boolean {
  return isStakeholderExceptionRule(`${rule} ${triggerConditions}`) && !(checklist.affectedPartyPresent && checklist.affectedPartyComplianceInterest);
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
export interface TriggerVerification {
  affectedParty: TriggerFieldVerification;
  complianceInterest: TriggerFieldVerification;
  pollutionDetected: boolean;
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
