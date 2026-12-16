import { TaskLinkValidationError } from '../errors/task.errors';
import {
  canManageTaskLinks,
  formatCreatedLinkHistoryNotes,
  formatRemovedLinkHistoryNotes,
  isSymmetricLinkType,
  resolveLinkDirectionLabel,
  resolveStoredLinkPair,
} from './task-link-rules';

describe('task-link-rules', () => {
  it('identifies symmetric link types when label_inward is null or equals label', () => {
    expect(isSymmetricLinkType({ label: 'relates to', label_inward: null })).toBe(true);
    expect(isSymmetricLinkType({ label: 'relates to', label_inward: 'Relates To' })).toBe(true);
    expect(isSymmetricLinkType({ label: 'blocks', label_inward: 'is blocked by' })).toBe(false);
  });

  it('resolves canonical source/target pairs for outward and inward links and rejects self-links', () => {
    expect(
      resolveStoredLinkPair({ currentTaskId: 10, targetTaskId: 20, direction: 'outward' }),
    ).toEqual({ sourceTaskId: 10, targetTaskId: 20 });

    expect(
      resolveStoredLinkPair({ currentTaskId: 10, targetTaskId: 20, direction: 'inward' }),
    ).toEqual({ sourceTaskId: 20, targetTaskId: 10 });

    expect(() =>
      resolveStoredLinkPair({ currentTaskId: 10, targetTaskId: 10, direction: 'outward' }),
    ).toThrow(TaskLinkValidationError);
  });

  it('resolves outward and inward direction labels and formats dual task history notes', () => {
    const blocks = { label: 'blocks', label_inward: 'is blocked by' };
    expect(resolveLinkDirectionLabel(blocks, true)).toBe('blocks');
    expect(resolveLinkDirectionLabel(blocks, false)).toBe('is blocked by');

    expect(
      formatCreatedLinkHistoryNotes({
        linkType: blocks,
        sourceTaskCode: 'VNX-1',
        targetTaskCode: 'VNX-2',
      }),
    ).toEqual({
      sourceNote: 'Linked "blocks" VNX-2',
      targetNote: 'Linked "is blocked by" VNX-1',
    });

    expect(
      formatRemovedLinkHistoryNotes({
        linkType: { label: 'relates to', label_inward: null },
        sourceTaskCode: 'VNX-1',
        targetTaskCode: 'VNX-2',
      }),
    ).toEqual({
      sourceNote: 'Removed link "relates to" VNX-2',
      targetNote: 'Removed link "relates to" VNX-1',
    });
  });

  it('restricts link editing to Admin or the project manager', () => {
    expect(canManageTaskLinks({ actorEmpId: 5, isAdmin: true, projectManagerId: 9 })).toBe(true);
    expect(canManageTaskLinks({ actorEmpId: 9, isAdmin: false, projectManagerId: 9 })).toBe(true);
    expect(canManageTaskLinks({ actorEmpId: 5, isAdmin: false, projectManagerId: 9 })).toBe(false);
    expect(canManageTaskLinks({ actorEmpId: 5, isAdmin: false, projectManagerId: null })).toBe(false);
  });
});
