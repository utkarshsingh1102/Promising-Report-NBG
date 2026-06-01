import { backfillInspirationLibraryFromProjects } from '@/lib/inspiration-library';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Manual trigger to (re)scan every project and ingest its inspiration icons
 * into the cross-project library. Idempotent — uploads always win over
 * remote refs and re-running just refreshes timestamps for already-known
 * names.
 */
export async function POST() {
  const result = backfillInspirationLibraryFromProjects();
  return Response.json(result);
}
