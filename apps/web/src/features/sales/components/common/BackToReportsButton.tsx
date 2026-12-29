import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

/** Shown on target Sales pages when the user arrived by clicking a card in Sales Reports. */
export const BackToReportsButton: React.FC = () => {
  const [searchParams] = useSearchParams();
  if (searchParams.get('from') !== 'reports') return null;

  return (
    <Link
      to="/sales/reports"
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
      title="Back to Reports"
      aria-label="Back to Reports"
    >
      <ArrowLeft className="h-4 w-4" />
    </Link>
  );
};
