import React from 'react';
import { RefreshCw } from 'lucide-react';

/**
 * The one loader of the app: a ring with a fading tail (`.app-loader` in index.css; index.html shows the same ring
 * before the app itself has loaded). Do not add another spinner or skeleton: use one of these.
 */

/** The ring. It takes the size and the text colour it is given, so it fits in a button as well as on a page. */
export const Spinner: React.FC<{ className?: string; 'aria-label'?: string }> = ({ className = 'h-4 w-4', 'aria-label': label }) => (
  <span className={`app-loader ${className}`} role={label ? 'status' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
);

/** In the place of a card, a table or a list that is being fetched. */
export const SectionLoader: React.FC<{ label?: string; className?: string }> = ({ label = 'Loading…', className = 'py-12' }) => (
  <div role="status" aria-busy="true" className={`flex w-full flex-col items-center justify-center gap-3 text-center ${className}`}>
    <Spinner className="h-8 w-8 text-blue-600" />
    <p className="text-sm font-medium text-slate-500">{label}</p>
  </div>
);

/** In the place of a whole page. */
export const PageLoader: React.FC<{ label?: string; fullScreen?: boolean }> = ({ label = 'Loading…', fullScreen = false }) => (
  <div role="status" aria-busy="true" className={`flex w-full flex-col items-center justify-center gap-4 text-center ${fullScreen ? 'min-h-screen bg-slate-50' : 'min-h-[60vh]'}`}>
    <Spinner className="h-11 w-11 text-blue-600" />
    <p className="text-sm font-medium text-slate-500">{label}</p>
  </div>
);

/** Ring and words on one line, for small places. */
export const LoadingText: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span role="status" className="inline-flex items-center gap-2">
    <Spinner className="h-4 w-4 text-blue-600" />
    <span>{children}</span>
  </span>
);

/** The icon of a Refresh button: the arrows, and the ring while it is refreshing. */
export const RefreshIcon: React.FC<{ spinning?: boolean; className?: string }> = ({ spinning, className = 'h-4 w-4' }) =>
  spinning ? <Spinner className={className} /> : <RefreshCw className={className} />;
