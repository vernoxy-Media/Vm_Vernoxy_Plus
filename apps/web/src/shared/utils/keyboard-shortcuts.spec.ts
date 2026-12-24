import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isEditableTarget, matchGlobalShortcut } from './keyboard-shortcuts';

const baseCtx = {
  isAuthenticated: true,
  isHelpOpen: false,
  hasBlockingModalOpen: false,
  hasOpenIssue: false,
  isIssueListPage: true,
};

describe('keyboard-shortcuts', () => {
  it('ignores editable targets and modifier keys', () => {
    assert.equal(isEditableTarget({ tagName: 'INPUT' }), true);
    assert.equal(isEditableTarget({ tagName: 'TEXTAREA' }), true);
    assert.equal(isEditableTarget({ tagName: 'SELECT' }), true);
    assert.equal(isEditableTarget({ tagName: 'DIV', isContentEditable: true }), true);
    assert.equal(isEditableTarget({ tagName: 'BUTTON' }), false);

    assert.equal(
      matchGlobalShortcut({ key: 'c' }, { tagName: 'INPUT' }, baseCtx),
      null,
    );
    assert.equal(
      matchGlobalShortcut({ key: 'c', ctrlKey: true }, { tagName: 'BODY' }, baseCtx),
      null,
    );
    assert.equal(
      matchGlobalShortcut({ key: '?', metaKey: true }, { tagName: 'BODY' }, baseCtx),
      null,
    );
  });

  it('matches global c, /, ?, Esc', () => {
    assert.equal(matchGlobalShortcut({ key: 'c' }, { tagName: 'BODY' }, baseCtx), 'create_issue');
    assert.equal(matchGlobalShortcut({ key: '/' }, { tagName: 'BODY' }, baseCtx), 'focus_search');
    assert.equal(matchGlobalShortcut({ key: '?' }, { tagName: 'BODY' }, baseCtx), 'open_help');
    assert.equal(
      matchGlobalShortcut({ key: 'Escape' }, { tagName: 'BODY' }, { ...baseCtx, isHelpOpen: true }),
      'close_help',
    );
  });

  it('matches list navigation j/k/Enter/o and issue actions a/m', () => {
    assert.equal(matchGlobalShortcut({ key: 'j' }, { tagName: 'BODY' }, baseCtx), 'next_issue');
    assert.equal(matchGlobalShortcut({ key: 'k' }, { tagName: 'BODY' }, baseCtx), 'prev_issue');
    assert.equal(matchGlobalShortcut({ key: 'Enter' }, { tagName: 'BODY' }, baseCtx), 'open_issue');
    assert.equal(matchGlobalShortcut({ key: 'o' }, { tagName: 'BODY' }, baseCtx), 'open_issue');
    assert.equal(matchGlobalShortcut({ key: 'a' }, { tagName: 'BODY' }, baseCtx), 'assign_to_me');

    assert.equal(
      matchGlobalShortcut({ key: 'm' }, { tagName: 'BODY' }, { ...baseCtx, hasOpenIssue: true }),
      'focus_comment',
    );
    assert.equal(
      matchGlobalShortcut({ key: 'm' }, { tagName: 'BODY' }, { ...baseCtx, hasOpenIssue: false }),
      null,
    );
  });

  it('ignores shortcuts when a blocking modal is open', () => {
    assert.equal(
      matchGlobalShortcut(
        { key: 'j' },
        { tagName: 'BODY' },
        { ...baseCtx, hasBlockingModalOpen: true },
      ),
      null,
    );
  });
});
