import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { resolveIssueKeyApi } from '../api/clone-move-convert.api';

/** Resolves /issues/:key (current, legacy TSK-, or moved task_key_history key) and redirects to the issue. */
export const ResolveIssueKeyPage: React.FC = () => {
  const { key } = useParams<{ key: string }>();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    resolveIssueKeyApi(key)
      .then((res) => {
        if (cancelled) return;
        if (res.project_id) {
          navigate(`/projects/${res.project_id}?task=${res.task_id}`, { replace: true });
        } else {
          navigate(`/my-tasks?task=${res.task_id}`, { replace: true });
        }
      })
      .catch(() => {
        if (!cancelled) setError(`Issue "${key}" was not found or you do not have access to it.`);
      });
    return () => {
      cancelled = true;
    };
  }, [key, navigate]);

  if (error) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <p className="text-[15px] font-medium text-[#172B4D]">{error}</p>
        <Link
          to="/issues"
          className="mt-4 inline-block rounded-[3px] bg-[#0052CC] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#0747A6]"
        >
          Back to Issues
        </Link>
      </div>
    );
  }

  return (
    <div className="flex min-h-[50vh] items-center justify-center text-[#5E6C84]">
      <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Opening {key}…
    </div>
  );
};
