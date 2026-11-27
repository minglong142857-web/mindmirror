import { NextResponse } from 'next/server';
import { getDemoUserId, apiError, parseJson } from '@/lib/api';
import { saveShadowResult } from '@/lib/services/shadow';

type Context = { params: Promise<{ id: string }> };
export async function PATCH(request: Request, context: Context) {
  try { const { id } = await context.params; const body = await parseJson(request) as Record<string, unknown>; return NextResponse.json(await saveShadowResult(await getDemoUserId(), id, body.finalText as string, body.rating as number, body.feedback as string ?? '')); }
  catch (error) { return apiError(error); }
}
