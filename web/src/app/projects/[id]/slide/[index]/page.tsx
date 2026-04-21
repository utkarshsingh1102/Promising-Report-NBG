import { notFound } from 'next/navigation';
import { getProject } from '@/lib/projects';
import { paginateWithCategories } from '@/lib/initial-data';
import { Slide } from '@/components/Slide';

export const dynamic = 'force-dynamic';

/**
 * Headless print view — renders one slide at native 1920×1080 with no
 * editor chrome. Used by the export API (Playwright navigates here and
 * screenshots it).
 */
export default async function SlidePrintPage({
  params,
}: {
  params: Promise<{ id: string; index: string }>;
}) {
  const { id, index } = await params;
  const project = getProject(id);
  if (!project) notFound();
  const slides = paginateWithCategories(project.state.games);
  const i = Number(index);
  if (!Number.isInteger(i) || i < 0 || i >= slides.length) notFound();
  const s = slides[i];

  return (
    <div
      style={{
        width: 1920,
        height: 1080,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <Slide
        brand={project.state.brand}
        report={project.state.report}
        games={s.kind === 'games' ? s.games : []}
        titleText={s.kind === 'title' ? s.categoryName : undefined}
        reportFontOverrides={project.state.reportFontOverrides}
        scale={1}
      />
    </div>
  );
}
