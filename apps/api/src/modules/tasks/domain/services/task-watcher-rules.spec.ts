import {
  canManageOtherWatchers,
  collectAutoWatcherIds,
  resolveWatcherNotificationRecipients,
} from './task-watcher-rules';

describe('task-watcher-rules', () => {
  describe('canManageOtherWatchers', () => {
    it('allows admins and the project manager of the task', () => {
      expect(canManageOtherWatchers({ actorEmpId: 5, isAdmin: true, projectManagerId: 9 })).toBe(true);
      expect(canManageOtherWatchers({ actorEmpId: 9, isAdmin: false, projectManagerId: 9 })).toBe(true);
    });

    it('denies non-admin employees who are not the project manager', () => {
      expect(canManageOtherWatchers({ actorEmpId: 5, isAdmin: false, projectManagerId: 9 })).toBe(false);
      expect(canManageOtherWatchers({ actorEmpId: 5, isAdmin: false, projectManagerId: null })).toBe(false);
    });
  });

  describe('resolveWatcherNotificationRecipients', () => {
    it('excludes the actor, deduplicates watcher IDs, and excludes already-notified recipients', () => {
      expect(
        resolveWatcherNotificationRecipients({
          actorEmpId: 10,
          watcherIds: [10, 11, 12, 11, 13, 0, -5],
          alreadyNotifiedIds: [12],
        }),
      ).toEqual([11, 13]);
    });
  });

  describe('collectAutoWatcherIds', () => {
    it('collects unique valid IDs across reporter, assignees, lead, and QA assignee', () => {
      expect(
        collectAutoWatcherIds({
          createdBy: 1,
          assigneeIds: [2, 3, 2, null],
          leadEmployeeId: 2,
          qaAssigneeId: 4,
        }),
      ).toEqual([1, 2, 4, 3]);
    });
  });
});
