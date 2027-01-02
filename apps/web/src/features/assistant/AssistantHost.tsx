import React, { lazy, Suspense, useEffect } from 'react';
import { useAuth } from '@/features/auth/context/AuthContext';
import { claimAssistant, useAssistant } from './assistant-store';

// Downloaded when somebody opens it the first time
const AssistantPanel = lazy(() => import('./AssistantPanel').then((m) => ({ default: m.AssistantPanel })));

/** Keeps the assistant open across pages. It sits beside the routes, because every page brings its own layout. */
export const AssistantHost: React.FC = () => {
  const { user } = useAuth();
  const { open, empId } = useAssistant();
  const me = user?.emp_id ?? null;
  useEffect(() => claimAssistant(me), [me]);
  if (!open || me === null || empId !== me) return null;
  return (
    <Suspense fallback={null}>
      <AssistantPanel />
    </Suspense>
  );
};
