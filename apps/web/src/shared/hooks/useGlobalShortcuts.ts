import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/features/auth/context/AuthContext';
import { matchGlobalShortcut, type ShortcutTargetLike } from '../utils/keyboard-shortcuts';

function hasBlockingModal(): boolean {
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
  return dialogs.some((el) => {
    const isIssueDrawer =
      el.getAttribute('aria-label') === 'Task details' ||
      el.getAttribute('data-issue-drawer') === 'true';
    return !isIssueDrawer;
  });
}

function hasOpenIssueView(): boolean {
  return Boolean(
    document.querySelector('[data-issue-view="true"]') ||
      document.querySelector('[role="dialog"][aria-label="Task details"]'),
  );
}

export function useGlobalShortcuts() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    if (!user) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const isIssueListPage =
        location.pathname === '/issues' || location.pathname.startsWith('/projects');

      const action = matchGlobalShortcut(
        {
          key: e.key,
          metaKey: e.metaKey,
          ctrlKey: e.ctrlKey,
          altKey: e.altKey,
          shiftKey: e.shiftKey,
        },
        e.target as ShortcutTargetLike | null,
        {
          isAuthenticated: Boolean(user),
          isHelpOpen: helpOpen,
          hasBlockingModalOpen: hasBlockingModal(),
          hasOpenIssue: hasOpenIssueView(),
          isIssueListPage,
        },
      );

      if (!action) return;

      if (action === 'close_help') {
        e.preventDefault();
        setHelpOpen(false);
        return;
      }
      if (action === 'open_help') {
        e.preventDefault();
        setHelpOpen(true);
        return;
      }
      if (action === 'focus_search') {
        e.preventDefault();
        if (location.pathname === '/issues') {
          window.dispatchEvent(new CustomEvent('vernoxy:focus-issues-search'));
        } else {
          navigate('/issues?focus=1');
        }
        return;
      }
      if (action === 'create_issue') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('vernoxy:shortcut-create'));
        return;
      }
      if (action === 'next_issue' || action === 'prev_issue') {
        e.preventDefault();
        window.dispatchEvent(
          new CustomEvent('vernoxy:shortcut-nav', {
            detail: { direction: action === 'next_issue' ? 1 : -1 },
          }),
        );
        return;
      }
      if (action === 'open_issue') {
        const target = e.target as HTMLElement | null;
        if (e.key === 'Enter' && target && (target.tagName === 'BUTTON' || target.tagName === 'A')) {
          return;
        }
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('vernoxy:shortcut-open'));
        return;
      }
      if (action === 'assign_to_me') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('vernoxy:shortcut-assign-me'));
        return;
      }
      if (action === 'focus_comment') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('vernoxy:shortcut-comment'));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user, helpOpen, location.pathname, navigate]);

  return { helpOpen, setHelpOpen };
}
