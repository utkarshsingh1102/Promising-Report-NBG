import { NextRequest } from 'next/server';
import { dropJob, getJob } from '@/lib/export-jobs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 *   GET /api/projects/[id]/export/jobs/[jobId]/file
 *   → bytes (PDF / PNG / ZIP) with Content-Disposition set
 *
 * The job entry is dropped after a successful download.
 */
export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string; jobId: string }> },
) {
  const { id, jobId } = await ctx.params;
  const job = getJob(jobId);
  if (!job) return Response.json({ error: 'job not found' }, { status: 404 });
  if (job.projectId !== id) return Response.json({ error: 'project mismatch' }, { status: 404 });
  if (job.status === 'error') return Response.json({ error: job.error || 'job failed' }, { status: 500 });
  if (job.status !== 'done' || !job.file) {
    return Response.json({ error: 'job not finished' }, { status: 409 });
  }
  const { bytes, filename, mime } = job.file;
  dropJob(jobId);
  return new Response(bytes.buffer as ArrayBuffer, {
    status: 200,
    headers: {
      'Content-Type': mime,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
