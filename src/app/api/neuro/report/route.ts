import { NextResponse } from 'next/server';
import { apiError, getDemoUserId } from '@/lib/api';
import { exportNeuroDossierMarkdown, getNeuroWorkspaceState } from '@/lib/services/neuro-twin';

export async function GET(request: Request) {
  try {
    const userId = await getDemoUserId();
    const url = new URL(request.url);
    const format = url.searchParams.get('format') ?? 'markdown';
    if (format === 'json') {
      const state = await getNeuroWorkspaceState(userId);
      return new NextResponse(JSON.stringify(state.dossier, null, 2), {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="mindmirror-neuro-dossier.json"',
        },
      });
    }
    const { markdown, filename } = await exportNeuroDossierMarkdown(userId);
    return new NextResponse(markdown, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
