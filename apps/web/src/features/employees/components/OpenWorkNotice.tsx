import React from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList } from 'lucide-react';
import { stageName } from '@/features/tasks/utils/stage-labels';
import { useDeactivateWarningQuery } from '@/features/organization/hooks/use-organization';

/** Open tasks and bugs of somebody who leaves (or has left), with a way to give them to somebody else. */
export const OpenWorkNotice: React.FC<{ empId: number; name: string; className?: string }> = ({ empId, name, className = '' }) => {
  const { data } = useDeactivateWarningQuery(empId);
  const work = data?.open_work;
  if (!work || work.tasks.length + work.qa_tasks.length + work.lead_tasks + work.bugs === 0) return null;
  const some = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
  const link = 'font-semibold underline underline-offset-2 hover:text-amber-950';
  const stageLinks = (stages: Array<{ stage: string; count: number }>, who: 'assignee_id' | 'qa_assignee_id') =>
    stages.map((s, i) => (
      <React.Fragment key={s.stage}>
        {i > 0 && ', '}
        <Link to={`/issues?${who}=${empId}&stage=${s.stage}`} target="_blank" rel="noreferrer" className={link}>
          {s.count} {stageName(s.stage)}
        </Link>
      </React.Fragment>
    ));

  return (
    <div role="alert" className={`flex items-start gap-3 rounded-2xl border border-amber-200/80 bg-amber-50 p-4 text-left text-xs leading-relaxed text-amber-900 ${className}`}>
      <ClipboardList className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
      <div>
        <p className="font-bold">{name} still has open work. Please give it to somebody else.</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          {work.tasks.length > 0 && <li>Assigned tasks: {stageLinks(work.tasks, 'assignee_id')}. Select them in Issues to change the assignee in one step.</li>}
          {work.qa_tasks.length > 0 && <li>Tasks to test: {stageLinks(work.qa_tasks, 'qa_assignee_id')}</li>}
          {work.lead_tasks > 0 && <li>Lead of {some(work.lead_tasks, 'open parent task', 'open parent tasks')}</li>}
          {work.bugs > 0 && (
            <li>
              {some(work.bugs, 'open bug', 'open bugs')}
              {work.bug_projects.length > 0 && ' in '}
              {work.bug_projects.map((p, i) => (
                <React.Fragment key={p.project_id}>
                  {i > 0 && ', '}
                  <Link to={`/projects/${p.project_id}?view=bugs`} target="_blank" rel="noreferrer" className={link}>
                    {p.project_name}
                  </Link>
                </React.Fragment>
              ))}
            </li>
          )}
        </ul>
      </div>
    </div>
  );
};
