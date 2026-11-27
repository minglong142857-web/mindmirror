import { NextResponse } from 'next/server';
import { getDemoUserId, apiError, parseJson } from '@/lib/api';
import { deleteCognitiveItem, denyCognitiveItem, editCognitiveItem, expireCognitiveItem } from '@/lib/services/cognition';

type Context = { params: Promise<{ id: string }> };
export async function PATCH(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const body = await parseJson(request) as Record<string, unknown>;
    const userId = await getDemoUserId();
    const { action, ...changes } = body;
    const result = action === 'deny'
      ? await denyCognitiveItem(userId, id, body.details as string)
      : action === 'expire'
        ? await expireCognitiveItem(userId, id)
        : await editCognitiveItem(userId, id, changes);
    return NextResponse.json(result);
  } catch (error) { return apiError(error); }
}

export async function DELETE(_request: Request, context: Context) {
  try { const { id } = await context.params; return NextResponse.json(await deleteCognitiveItem(await getDemoUserId(), id)); }
  catch (error) { return apiError(error); }
}
