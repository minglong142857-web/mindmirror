import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/db/prisma';
import { saveShadowResult } from '../../src/lib/services/shadow';

describe('shadow task persistence workflow', () => {
  let userId: string;
  let taskId: string;
  beforeAll(async () => {
    userId = (await prisma.user.create({ data: { email: `shadow-${Date.now()}@example.invalid`, name: 'Shadow Test' } })).id;
    taskId = (await prisma.shadowTask.create({ data: { userId, title: 'Reply to a colleague', prompt: 'Draft a reply', draft: 'I will send it soon.' } })).id;
  });
  afterAll(async () => { if (userId) await prisma.user.delete({ where: { id: userId } }); });

  it('saves meaningful edits as evidence with an auditable correction', async () => {
    const result = await saveShadowResult(userId, taskId, 'I can send the revised plan by Thursday after checking the dates.', 4, 'I made the deadline explicit.');
    expect(result.task).toMatchObject({ finalText: 'I can send the revised plan by Thursday after checking the dates.', selfRating: 4, status: 'completed' });
    expect(result.evidence).toMatchObject({ kind: 'shadow_edit' });
    await expect(prisma.userCorrection.findFirst({ where: { userId, targetType: 'shadow_task' } })).resolves.toMatchObject({ evidenceId: result.evidence?.id });
  });
});
