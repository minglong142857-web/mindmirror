import { NextResponse } from 'next/server';
import { getDemoUserId, apiError, parseJson } from '@/lib/api';
import { prepareDecision } from '@/lib/services/decisions';

export async function POST(request: Request) {
  try { const body = await parseJson(request) as Record<string, unknown>; return NextResponse.json(await prepareDecision(await getDemoUserId(), body.scenarioId as string)); }
  catch (error) { return apiError(error); }
}
