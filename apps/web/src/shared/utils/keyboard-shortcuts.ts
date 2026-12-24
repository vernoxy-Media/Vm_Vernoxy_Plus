export type GlobalShortcutAction =
  | 'create_issue'
  | 'focus_search'
  | 'next_issue'
  | 'prev_issue'
  | 'open_issue'
  | 'assign_to_me'
  | 'focus_comment'
  | 'open_help'
  | 'close_help';

export interface ShortcutKeyEventLike {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}

export interface ShortcutTargetLike {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
}

export interface ShortcutContext {
  isAuthenticated: boolean;
  isHelpOpen: boolean;
  hasBlockingModalOpen: boolean;
  hasOpenIssue: boolean;
  isIssueListPage: boolean;
}

export function isEditableTarget(target: ShortcutTargetLike | null | undefined): boolean {
  if (!target) return false;
  const tag = (target.tagName ?? '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  if (target.getAttribute?.('contenteditable') === 'true') return true;
  if (target.closest?.('[contenteditable="true"]')) return true;
  return false;
}

export function matchGlobalShortcut(
  event: ShortcutKeyEventLike,
  target: ShortcutTargetLike | null | undefined,
  ctx: ShortcutContext,
): GlobalShortcutAction | null {
  if (!ctx.isAuthenticated) return null;
  if (event.metaKey || event.ctrlKey || event.altKey) return null;

  if (ctx.isHelpOpen) {
    if (event.key === 'Escape' || event.key === '?') return 'close_help';
    return null;
  }

  if (isEditableTarget(target)) return null;
  if (ctx.hasBlockingModalOpen) return null;

  const k = event.key;
  if (k === '?') return 'open_help';
  if (k === '/') return 'focus_search';
  if (k === 'c' || k === 'C') return 'create_issue';

  if (ctx.hasOpenIssue) {
    if (k === 'm' || k === 'M') return 'focus_comment';
    if (k === 'a' || k === 'A') return 'assign_to_me';
  }

  if (ctx.isIssueListPage) {
    if (k === 'j' || k === 'J') return 'next_issue';
    if (k === 'k' || k === 'K') return 'prev_issue';
    if (k === 'Enter' || k === 'o' || k === 'O') return 'open_issue';
    if (k === 'a' || k === 'A') return 'assign_to_me';
  }

  return null;
}
