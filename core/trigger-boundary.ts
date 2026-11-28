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
