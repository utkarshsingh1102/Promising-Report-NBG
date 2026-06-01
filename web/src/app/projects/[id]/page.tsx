import { notFound } from 'next/navigation';
import { getProject } from '@/lib/projects';
import { ProjectEditor } from '@/components/ProjectEditor';
import { enrichGamesFromLibrary } from '@/lib/inspiration-library';

export const dynamic = 'force-dynamic';

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = getProject(id);
  if (!project) notFound();
  // Pull any inspiration icons the library knows about into project state
  // so manual uploads from other projects show up here automatically.
  // Inspirations with no library entry stay blank — never auto-fetched.
  const enrichedGames = enrichGamesFromLibrary(project.state.games);
  const initialState = { ...project.state, games: enrichedGames };
  return (
    <ProjectEditor
      projectId={project.id}
      initialName={project.name}
      initialState={initialState}
    />
  );
}
