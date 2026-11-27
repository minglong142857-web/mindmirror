import { NextResponse } from 'next/server';
import { getDemoUserId, apiError, parseJson } from '@/lib/api';
import { answerDecision } from '@/lib/services/decisions';

type Context = { params: Promise<{ id: string }> };
export async function POST(request: Request, context: Context) {
  try { const { id } = await context.params; const body = await parseJson(request) as Record<string, unknown>; return NextResponse.json(await answerDecision(await getDemoUserId(), id, body.choice as string, body.reason as string ?? '')); }
  catch (error) { return apiError(error); }
}
