import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { prisma } from './db/prisma';

export async function getDemoUserId() {
  const user = await prisma.user.findUnique({ where: { email: 'demo@mindmirror.invalid' }, select: { id: true } });
  if (!user) throw new Error('Demo user unavailable.');
  return user.id;
}

export async function apiError(error: unknown) {
  if (error instanceof ZodError) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  const message = error instanceof Error ? error.message : '';
  if (message === 'Invalid answer choice.') return NextResponse.json({ error: message }, { status: 400 });
  if (/not found|no pending/i.test(message)) return NextResponse.json({ error: 'Requested record not found.' }, { status: 404 });
  return NextResponse.json({ error: 'Request could not be completed.' }, { status: 500 });
}

export async function parseJson(request: Request): Promise<unknown> {
  try { return await request.json(); } catch { throw new ZodError([]); }
}
