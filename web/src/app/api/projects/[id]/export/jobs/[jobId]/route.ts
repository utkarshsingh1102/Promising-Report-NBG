import { NextRequest } from 'next/server';
import { getJob } from '@/lib/export-jobs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 *   GET /api/projects/[id]/export/jobs/[jobId]
 *   → { status, total, built, currentLabel, error? }
 */
export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string; jobId: string }> },
) {
  const { id, jobId } = await ctx.params;
  const job = getJob(jobId);
  if (!job) return Response.json({ error: 'job not found' }, { status: 404 });
  if (job.projectId !== id) return Response.json({ error: 'project mismatch' }, { status: 404 });
  return Response.json({
    status: job.status,
    total: job.total,
    built: job.built,
    currentLabel: job.currentLabel,
    error: job.error,
    filename: job.file?.filename,
  });
}
