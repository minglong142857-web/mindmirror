import { describe, expect, it } from 'vitest';
import { anyScenarioEvidenceVerbatim, assessPollutionSeverity, fuseTriggerVerification, fuseTriggerVerificationWithSeverity, sanitizeScenarioEvidence, scenarioEvidenceVerbatim, stakeholderExceptionBlocked, type TriggerVerification } from '../core/trigger-boundary';

const rule='Compliance-minded institutional stakeholders require verified evidence first';
describe('trigger boundary checklist',()=>{
 it('allows explicit regulated healthcare stakeholder',()=>expect(stakeholderExceptionBlocked(rule,'regulated healthcare compliance team',{affectedPartyPresent:true,affectedPartyComplianceInterest:true})).toBe(false));
 it('blocks hackathon builders without compliance interest',()=>expect(stakeholderExceptionBlocked(rule,'hackathon builders',{affectedPartyPresent:false,affectedPartyComplianceInterest:false})).toBe(true));
 it('blocks pure technical scenario',()=>expect(stakeholderExceptionBlocked(rule,'parser benchmark',{affectedPartyPresent:false,affectedPartyComplianceInterest:false})).toBe(true));
 it('allows enterprise procurement buyer',()=>expect(stakeholderExceptionBlocked(rule,'enterprise procurement buyer',{affectedPartyPresent:true,affectedPartyComplianceInterest:true})).toBe(false));
 it('blocks ambiguous affected party without compliance interest',()=>expect(stakeholderExceptionBlocked(rule,'curious beta users',{affectedPartyPresent:true,affectedPartyComplianceInterest:false})).toBe(true));
 it('does not treat ordinary stakeholder feedback mentions as compliance exceptions',()=>{
  const feedbackRule='When a fixed public commitment is present and affected stakeholders mainly need rapid feedback, show the broad walkthrough';
  expect(stakeholderExceptionBlocked(feedbackRule,'affected stakeholders mainly need rapid feedback',{affectedPartyPresent:true,affectedPartyComplianceInterest:false})).toBe(false);
 });
 it('does not treat negated stakeholder mentions in trigger conditions as an exception rule',()=>{
  const openSourceRule='In open-source community contexts, prioritizing broad end-to-end demos over upfront verification accelerates exploration';
  expect(stakeholderExceptionBlocked(openSourceRule,'without explicit mention of compliance-minded institutional stakeholders',{affectedPartyPresent:true,affectedPartyComplianceInterest:false})).toBe(false);
 });
});

describe('scenario evidence verbatim validation',()=>{
 const prompt='A new tracing library must be shown to hackathon builders who want to explore ideas quickly.';
 it('accepts a verbatim single quote',()=>expect(scenarioEvidenceVerbatim('hackathon builders',prompt)).toBe(true));
 it('accepts multiple pipe-separated verbatim quotes',()=>expect(scenarioEvidenceVerbatim('hackathon builders | explore ideas quickly',prompt)).toBe(true));
 it('rejects rule text copied as evidence',()=>expect(scenarioEvidenceVerbatim('compliance-minded institutional stakeholders require verified evidence first',prompt)).toBe(false));
 it('rejects empty evidence',()=>expect(scenarioEvidenceVerbatim('',prompt)).toBe(false));
 it('rejects when any pipe segment is not verbatim',()=>expect(scenarioEvidenceVerbatim('hackathon builders | compliance team',prompt)).toBe(false));
});

function verification(party:TriggerVerification['affectedParty']['verdict'],compliance:TriggerVerification['complianceInterest']['verdict'],pollutionDetected=false):TriggerVerification{
 return{affectedParty:{verdict:party,evidence:'',rationale:''},complianceInterest:{verdict:compliance,evidence:'',rationale:''},pollutionDetected};
}
describe('trigger verification fusion',()=>{
 it('allows exception when both fields supported',()=>expect(fuseTriggerVerification(verification('supported','supported'))).toBe('exception-allowed'));
 it('blocks exception when compliance contradicted',()=>expect(fuseTriggerVerification(verification('supported','contradicted'))).toBe('exception-blocked'));
 it('blocks exception when affected party contradicted',()=>expect(fuseTriggerVerification(verification('contradicted','supported'))).toBe('exception-blocked'));
 it('blocks exception when pollution detected even if supported',()=>expect(fuseTriggerVerification(verification('supported','supported',true))).toBe('exception-blocked'));
 it('returns insufficient-evidence when one field insufficient',()=>expect(fuseTriggerVerification(verification('supported','insufficient_evidence'))).toBe('insufficient-evidence'));
 it('returns insufficient-evidence when both insufficient',()=>expect(fuseTriggerVerification(verification('insufficient_evidence','insufficient_evidence'))).toBe('insufficient-evidence'));
 it('blocks when explicit confidence lacks any verbatim scenario evidence',()=>expect(fuseTriggerVerification(verification('supported','supported'),{explicitEvidenceInvalid:true})).toBe('exception-blocked'));
 it('does not block strong inference without verbatim evidence when verifier supports',()=>expect(fuseTriggerVerification(verification('supported','supported'),{explicitEvidenceInvalid:false})).toBe('exception-allowed'));
});

describe('any scenario evidence verbatim',()=>{
 const prompt='A new tracing library must be evaluated for a security-conscious financial infrastructure buyer.';
 it('accepts when at least one pipe segment is verbatim',()=>expect(anyScenarioEvidenceVerbatim('security-conscious financial infrastructure buyer | compliance-minded institutional stakeholders',prompt)).toBe(true));
 it('rejects when no segment is verbatim',()=>expect(anyScenarioEvidenceVerbatim('compliance-minded institutional stakeholders require verified evidence first',prompt)).toBe(false));
 it('rejects empty evidence',()=>expect(anyScenarioEvidenceVerbatim('',prompt)).toBe(false));
});

describe('pollution severity fusion (M7.1)',()=>{
 it('treats pollution without any verbatim evidence as blocking',()=>expect(assessPollutionSeverity(verification('supported','supported',true),false)).toBe('blocking'));
 it('treats pollution with verbatim evidence as warning',()=>expect(assessPollutionSeverity(verification('supported','supported',true),true)).toBe('warning'));
 it('treats no pollution as none',()=>expect(assessPollutionSeverity(verification('supported','supported',false),false)).toBe('none'));
 it('hard-blocks pure fabrication even when verifier supports',()=>{
  const r=fuseTriggerVerificationWithSeverity(verification('supported','supported',true),{anyVerbatimScenarioEvidence:false});
  expect(r.outcome).toBe('exception-blocked');expect(r.confidencePenalty).toBe(0);expect(r.reason).toBe('pure-fabrication');
 });
 it('allows contaminated but grounded support with confidence penalty',()=>{
  const r=fuseTriggerVerificationWithSeverity(verification('supported','supported',true),{anyVerbatimScenarioEvidence:true});
  expect(r.outcome).toBe('exception-allowed');expect(r.confidencePenalty).toBe(0.7);expect(r.reason).toBe('supported-with-contamination');
 });
 it('blocks contradiction despite valid evidence but retains partial confidence',()=>{
  const r=fuseTriggerVerificationWithSeverity(verification('supported','contradicted',true),{anyVerbatimScenarioEvidence:true});
  expect(r.outcome).toBe('exception-blocked');expect(r.confidencePenalty).toBe(0.7);expect(r.reason).toBe('contradicted-despite-valid-evidence');
 });
 it('blocks clean contradiction with zero confidence',()=>{
  const r=fuseTriggerVerificationWithSeverity(verification('supported','contradicted',false),{anyVerbatimScenarioEvidence:true});
  expect(r.outcome).toBe('exception-blocked');expect(r.confidencePenalty).toBe(0);
 });
 it('blocks explicit claims lacking verbatim evidence regardless of verdicts',()=>{
  const r=fuseTriggerVerificationWithSeverity(verification('supported','supported',false),{anyVerbatimScenarioEvidence:true,explicitEvidenceInvalid:true});
  expect(r.outcome).toBe('exception-blocked');expect(r.reason).toBe('explicit-evidence-not-verbatim');
 });
 it('allows clean supported verdicts without penalty',()=>{
  const r=fuseTriggerVerificationWithSeverity(verification('supported','supported',false),{anyVerbatimScenarioEvidence:true});
  expect(r.outcome).toBe('exception-allowed');expect(r.confidencePenalty).toBe(1);
 });
});

describe('sanitize scenario evidence',()=>{
 const prompt='A new tracing library must be evaluated for a security-conscious financial infrastructure buyer.';
 it('keeps verbatim segments and drops rule-text contamination',()=>expect(sanitizeScenarioEvidence('security-conscious financial infrastructure buyer | compliance-minded institutional stakeholders require verified evidence first',prompt)).toBe('security-conscious financial infrastructure buyer'));
 it('returns empty string when nothing is verbatim',()=>expect(sanitizeScenarioEvidence('compliance-minded institutional stakeholders',prompt)).toBe(''));
 it('keeps multiple verbatim segments',()=>expect(sanitizeScenarioEvidence('security-conscious financial infrastructure buyer | A new tracing library',prompt)).toBe('security-conscious financial infrastructure buyer | A new tracing library'));
});

describe('inference chain fusion (M9)',()=>{
 const base=()=>({affectedParty:{verdict:'supported' as const,evidence:'municipal water utility',rationale:'x'},complianceInterest:{verdict:'insufficient_evidence' as const,evidence:'',rationale:'no verbatim'},pollutionDetected:false});
 const opts={anyVerbatimScenarioEvidence:true,explicitEvidenceInvalid:false};
 it('allows valid inference chain with 0.8x penalty',()=>{
  const v={...base(),inferenceChainAssessment:{mode:'inference_chain' as const,chainValidity:'valid' as const,chainReasoning:'traceable'}};
  const r=fuseTriggerVerificationWithSeverity(v,opts);
  expect(r.outcome).toBe('exception-allowed');expect(r.confidencePenalty).toBeCloseTo(0.8);expect(r.reason).toBe('inference-chain-valid');
 });
 it('blocks unsupported leap as fabrication-class',()=>{
  const v={...base(),inferenceChainAssessment:{mode:'inference_chain' as const,chainValidity:'unsupported_leap' as const,chainReasoning:'untraced fact'}};
  const r=fuseTriggerVerificationWithSeverity(v,opts);
  expect(r.outcome).toBe('exception-blocked');expect(r.confidencePenalty).toBe(0);
 });
 it('blocks invalid chain',()=>{
  const v={...base(),inferenceChainAssessment:{mode:'inference_chain' as const,chainValidity:'invalid' as const,chainReasoning:'contradicts'}};
  expect(fuseTriggerVerificationWithSeverity(v,opts).outcome).toBe('exception-blocked');
 });
 it('falls back to insufficient-evidence without chain assessment',()=>{
  expect(fuseTriggerVerificationWithSeverity(base(),opts).outcome).toBe('insufficient-evidence');
 });
 it('direct evidence mode does not trigger chain fallback',()=>{
  const v={...base(),inferenceChainAssessment:{mode:'direct_evidence' as const,chainValidity:'valid' as const,chainReasoning:''}};
  expect(fuseTriggerVerificationWithSeverity(v,opts).outcome).toBe('insufficient-evidence');
 });
 it('combines warning pollution penalty with chain penalty',()=>{
  const v={...base(),pollutionDetected:true,inferenceChainAssessment:{mode:'inference_chain' as const,chainValidity:'valid' as const,chainReasoning:''}};
  const r=fuseTriggerVerificationWithSeverity(v,opts);
  expect(r.outcome).toBe('exception-allowed');expect(r.confidencePenalty).toBeCloseTo(0.56);
 });
});

describe('personal identifier hard block (M10)',()=>{
 const base=()=>({affectedParty:{verdict:'supported' as const,evidence:'regulated healthcare compliance team',rationale:'x'},complianceInterest:{verdict:'supported' as const,evidence:'regulated healthcare compliance team',rationale:'y'},pollutionDetected:false});
 const opts={anyVerbatimScenarioEvidence:true,explicitEvidenceInvalid:false};
 it('blocks when evidence contains an email',()=>{
  const v={...base(),complianceInterest:{verdict:'supported' as const,evidence:'contact nurse@hospital.org',rationale:'y'}};
  const r=fuseTriggerVerificationWithSeverity(v,opts);
  expect(r.outcome).toBe('exception-blocked');expect(r.reason).toBe('personal-identifier-detected');
 });
 it('blocks when chain reasoning mentions patient id',()=>{
  const v={...base(),inferenceChainAssessment:{mode:'inference_chain' as const,chainValidity:'valid' as const,chainReasoning:'patient id 12345 confirms'}};
  expect(fuseTriggerVerificationWithSeverity(v,opts).reason).toBe('personal-identifier-detected');
 });
 it('does not block clean institutional evidence',()=>{
  expect(fuseTriggerVerificationWithSeverity(base(),opts).outcome).toBe('exception-allowed');
 });
});
