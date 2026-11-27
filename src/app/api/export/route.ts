import { NextResponse } from 'next/server';
import { getDemoUserId, apiError } from '@/lib/api';
import { exportUserData } from '@/lib/services/export';

export async function GET() { try { return NextResponse.json(await exportUserData(await getDemoUserId())); } catch (error) { return apiError(error); } }
