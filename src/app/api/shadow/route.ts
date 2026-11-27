import { NextResponse } from 'next/server';
import { getDemoUserId, apiError, parseJson } from '@/lib/api';
import { createShadowTask, getShadowTasks } from '@/lib/services/shadow';

export async function GET() { try { return NextResponse.json(await getShadowTasks(await getDemoUserId())); } catch (error) { return apiError(error); } }
export async function POST(request: Request) { try { return NextResponse.json(await createShadowTask(await getDemoUserId(), await parseJson(request)), { status: 201 }); } catch (error) { return apiError(error); } }
