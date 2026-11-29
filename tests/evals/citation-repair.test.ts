import { describe, expect, it } from 'vitest';
import { repairUniqueNearExactCitationIds } from '../../core/citation-repair';

describe('citation repair', () => {
  const valid = ['cmx1m9ypq00ifza8oxnfcehl4', 'cmx1aaaaaaaaaaaaaaaaaaaa'];

  it('repairs a unique one-character omission in an opaque item id', () => {
    const result = repairUniqueNearExactCitationIds(['cmx1m9yp00ifza8oxnfcehl4'], valid);
    expect(result.ids).toEqual(['cmx1m9ypq00ifza8oxnfcehl4']);
    expect(result.repaired).toEqual([{ from: 'cmx1m9yp00ifza8oxnfcehl4', to: 'cmx1m9ypq00ifza8oxnfcehl4' }]);
  });

  it('does not invent or over-repair citations', () => {
    expect(repairUniqueNearExactCitationIds([], valid).ids).toEqual([]);
    expect(repairUniqueNearExactCitationIds(['completely-different'], valid).ids).toEqual(['completely-different']);
  });
});
