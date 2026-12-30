import React from 'react';
import { PageLoader, SectionLoader } from '@/shared/ui/Loader';

/** While a list, a row of cards or a record is being fetched: the loader of the app. */
export const TableSkeleton: React.FC<{ rows?: number; columns?: number }> = () => (
  <div className="rounded-xl border border-slate-200/80 bg-white">
    <SectionLoader className="py-20" />
  </div>
);

export const CardSkeleton: React.FC<{ count?: number }> = () => <SectionLoader />;

export const DetailSkeleton: React.FC = () => <PageLoader />;
