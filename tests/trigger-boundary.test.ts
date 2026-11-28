import { describe, expect, it } from 'vitest';
import { stakeholderExceptionBlocked } from '../core/trigger-boundary';

const rule='Compliance-minded institutional stakeholders require verified evidence first';
describe('trigger boundary checklist',()=>{
 it('allows explicit regulated healthcare stakeholder',()=>expect(stakeholderExceptionBlocked(rule,'regulated healthcare compliance team',{affectedPartyPresent:true,affectedPartyComplianceInterest:true})).toBe(false));
 it('blocks hackathon builders without compliance interest',()=>expect(stakeholderExceptionBlocked(rule,'hackathon builders',{affectedPartyPresent:false,affectedPartyComplianceInterest:false})).toBe(true));
 it('blocks pure technical scenario',()=>expect(stakeholderExceptionBlocked(rule,'parser benchmark',{affectedPartyPresent:false,affectedPartyComplianceInterest:false})).toBe(true));
 it('allows enterprise procurement buyer',()=>expect(stakeholderExceptionBlocked(rule,'enterprise procurement buyer',{affectedPartyPresent:true,affectedPartyComplianceInterest:true})).toBe(false));
 it('blocks ambiguous affected party without compliance interest',()=>expect(stakeholderExceptionBlocked(rule,'curious beta users',{affectedPartyPresent:true,affectedPartyComplianceInterest:false})).toBe(true));
});
