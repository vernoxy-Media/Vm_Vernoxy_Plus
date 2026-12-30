import React from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ProjectWorkspace } from '../components/ProjectWorkspace';

/**
 * /projects/:id, one project on a page of its own. ?view= names the open section (board, backlog, reports …),
 * and ?task=12 or ?bug=3 opens that issue straight away (links from My tasks and My bugs).
 */
export const ProjectWorkspacePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const projectId = Number(id);
  if (!Number.isInteger(projectId) || projectId <= 0) return <Navigate to="/projects" replace />;

  return (
    <ProjectWorkspace
      key={projectId}
      projectId={projectId}
      initialTaskId={params.get('task') ? Number(params.get('task')) : null}
      initialBugId={params.get('bug') ? Number(params.get('bug')) : null}
      onClose={() => navigate('/projects')}
    />
  );
};
