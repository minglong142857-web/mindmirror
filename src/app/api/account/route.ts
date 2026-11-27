import { NextResponse } from 'next/server';
import { getDemoUserId, apiError } from '@/lib/api';
import { deleteUserData } from '@/lib/services/export';

export async function DELETE() { try { return NextResponse.json(await deleteUserData(await getDemoUserId())); } catch (error) { return apiError(error); } }
