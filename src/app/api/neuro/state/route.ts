import { NextResponse } from 'next/server';
import { apiError, getDemoUserId, parseJson } from '@/lib/api';
import { getNeuroWorkspaceState, resetNeuroData } from '@/lib/services/neuro-twin';

export async function GET() {
  try {
    const userId = await getDemoUserId();
    return NextResponse.json(await getNeuroWorkspaceState(userId));
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const userId = await getDemoUserId();
    const body = (await parseJson(request)) as { mode?: string };
    const mode = body.mode === 'all_neuro' ? 'all_neuro' : 'seed_only';
    return NextResponse.json(await resetNeuroData(userId, mode));
  } catch (error) {
    return apiError(error);
  }
}
