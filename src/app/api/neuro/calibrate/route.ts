import { NextResponse } from 'next/server';
import { apiError, getDemoUserId, parseJson } from '@/lib/api';
import { submitCalibrationTrial } from '@/lib/services/neuro-twin';

export async function POST(request: Request) {
  try {
    const userId = await getDemoUserId();
    return NextResponse.json(await submitCalibrationTrial(userId, await parseJson(request)));
  } catch (error) {
    return apiError(error);
  }
}
