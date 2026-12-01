import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mergeTaskActivity, tokenizeCommentMentions } from './task-activity';

describe('tokenizeCommentMentions', () => {
  it('highlights only employees from mentioned_employees and keeps raw text unescaped-safe', () => {
    const segs = tokenizeCommentMentions('Hi @Alice Smith please check <img src=x> and @Bob', [
      { emp_id: 2, name: 'Alice Smith' },
    ]);
    assert.deepEqual(segs, [
      { text: 'Hi ' },
      { text: '@Alice Smith', emp_id: 2 },
      { text: ' please check <img src=x> and @Bob' },
    ]);
  });

  it('returns single plain segment when no mentions exist', () => {
    assert.deepEqual(tokenizeCommentMentions('Plain note', []), [{ text: 'Plain note' }]);
  });
});

describe('mergeTaskActivity', () => {
  it('merges comments, worklog, and non-comment history sorted newest-first without duplicating comment audit events', () => {
    const merged = mergeTaskActivity({
      comments: [
        {
          comment_id: 10,
          task_id: 1,
          parent_comment_id: null,
          author_emp_id: 5,
          author_name: 'Dev',
          author_avatar: null,
          body: 'Updated PR',
          mentioned_emp_ids: [],
          mentioned_employees: [],
          attachments: [],
          reactions: [],
          is_edited: false,
          edited_at: null,
          created_at: '2026-12-01T10:05:00.000Z',
          updated_at: null,
          replies: [],
        },
      ],
      worklog: [
        {
          log_id: 'w1',
          employee_id: 5,
          employee_name: 'Dev',
          action: 'start',
          timestamp: '2026-12-01T10:10:00.000Z',
        },
      ],
      history: [
        {
          history_id: 'h1',
          event_type: 'comment_added',
          created_at: '2026-12-01T10:05:00.000Z',
        },
        {
          history_id: 'h2',
          event_type: 'stage_changed',
          from_stage: 'assigned',
          to_stage: 'in_progress',
          created_at: '2026-12-01T10:00:00.000Z',
        },
      ],
    });

    assert.deepEqual(
      merged.map((m) => m.id),
      ['worklog-w1', 'comment-10', 'history-h2'],
    );
  });
});
