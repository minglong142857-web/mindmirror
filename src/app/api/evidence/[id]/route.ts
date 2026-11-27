import { NextResponse } from 'next/server';
import { getDemoUserId, apiError, parseJson } from '@/lib/api';
import { deleteEvidence, editEvidence, expireEvidence } from '@/lib/services/cognition';

type Context = { params: Promise<{ id: string }> };
export async function PATCH(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const body = await parseJson(request) as Record<string, unknown>;
    const userId = await getDemoUserId();
    const { action, ...changes } = body;
    return NextResponse.json(action === 'expire' ? await expireEvidence(userId, id) : await editEvidence(userId, id, changes));
  } catch (error) { return apiError(error); }
}
export async function DELETE(_request: Request, context: Context) {
  try { const { id } = await context.params; return NextResponse.json(await deleteEvidence(await getDemoUserId(), id)); }
  catch (error) { return apiError(error); }
}
