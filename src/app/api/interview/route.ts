import { NextResponse } from 'next/server';
import { getDemoUserId, apiError, parseJson } from '@/lib/api';
import { submitInterview } from '@/lib/services/interview';

export async function POST(request: Request) {
  try {
    const body = await parseJson(request) as Record<string, unknown>;
    return NextResponse.json(await submitInterview(await getDemoUserId(), body.text as string, body.context ?? {}), { status: 201 });
  } catch (error) { return apiError(error); }
}
