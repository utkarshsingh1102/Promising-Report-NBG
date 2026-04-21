import { NextRequest } from 'next/server';
import { startExportJob } from '@/lib/export-jobs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Starts an export job and returns its id so the client can poll for
 * progress and then fetch the final file.
 *
 *   POST /api/projects/[id]/export
 *   body: { format: 'png' | 'pdf', slides?: number[] | 'all' }
 *   →     { jobId, total }
 */
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  let body: { format: 'png' | 'pdf'; slides?: number[] | 'all' };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'invalid body' }, { status: 400 });
  }
  if (body.format !== 'png' && body.format !== 'pdf') {
    return Response.json({ error: 'format must be png or pdf' }, { status: 400 });
  }

  const reqUrl = new URL(request.url);
  const baseUrl = `${reqUrl.protocol}//${reqUrl.host}`;

  const result = startExportJob({
    projectId: id,
    format: body.format,
    slides: body.slides,
    baseUrl,
  });
  if ('error' in result) return Response.json({ error: result.error }, { status: 400 });

  return Response.json({ jobId: result.jobId, total: result.job.total });
}
