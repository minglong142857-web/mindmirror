import { NextResponse } from 'next/server';
import { getDemoUserId, apiError } from '@/lib/api';
import { getDashboard } from '@/lib/services/metrics';
import { getProvider } from '@/lib/services/shared';

export async function GET() {
  try { return NextResponse.json({ ...await getDashboard(await getDemoUserId()), provider: getProvider().label }); }
  catch (error) { return apiError(error); }
}
