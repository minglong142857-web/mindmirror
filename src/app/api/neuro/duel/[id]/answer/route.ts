import { NextResponse } from 'next/server';
import { apiError, getDemoUserId, parseJson } from '@/lib/api';
import { answerBlindDuel } from '@/lib/services/neuro-twin';

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const userId = await getDemoUserId();
    return NextResponse.json(await answerBlindDuel(userId, id, await parseJson(request)));
  } catch (error) {
    return apiError(error);
  }
}
