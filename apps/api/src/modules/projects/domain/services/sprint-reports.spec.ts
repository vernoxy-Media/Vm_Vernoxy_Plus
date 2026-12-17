import { buildSprintReport, buildVelocityReport, type SprintReportSprintInput, type SprintReportTaskInput } from './sprint-reports';

const makeTask = (id: number, stage: string, sp: number | null, parentTaskId: number | null = null): SprintReportTaskInput => ({
  task_id: id,
  task_code: `TSK-${id}`,
  title: `Task ${id}`,
  priority: 'medium',
  stage,
  story_points: sp,
  issue_type_id: 1,
  issue_type_code: parentTaskId ? 'subtask' : 'story',
  issue_type_label: parentTaskId ? 'Sub-task' : 'Story',
  epic_id: null,
  epic_key: null,
  epic_name: null,
  epic_color: null,
  assignees: [],
  parent_task_id: parentTaskId,
});

const baseSprint: SprintReportSprintInput = {
  sprint_id: 10,
  project_id: 1,
  sprint_name: 'Sprint 1',
  sprint_goal: 'Ship v1',
  status: 'completed',
  start_date: '2026-10-05', // Monday
  end_date: '2026-10-09',   // Friday (5 working days; if weekend is included it stays flat)
  started_at: '2026-10-05T09:00:00.000Z',
  completed_at: '2026-10-09T18:00:00.000Z',
};

describe('sprint-reports', () => {
  it('computes working-day burndown keeping holidays and weekends flat, counts parents only, and flags mid-sprint additions', () => {
    const report = buildSprintReport({
      sprint: baseSprint,
      metric: 'points',
      holidays: [{ date: '2026-10-07', name: 'Mid-Sprint Holiday' }],
      currentTasks: [
        makeTask(1, 'completed', 5),
        makeTask(2, 'in_progress', 5),
        makeTask(3, 'completed', 3), // added mid-sprint
        makeTask(4, 'completed', 99, 1), // sub-task must be ignored!
      ],
      removedTasks: [makeTask(5, 'assigned', 4)],
      scopeEvents: [
        { event_id: 1, task_id: 1, parent_task_id: null, event_type: 'added', old_points: null, new_points: 5, occurred_at: '2026-10-05T09:00:00.000Z' },
        { event_id: 2, task_id: 2, parent_task_id: null, event_type: 'added', old_points: null, new_points: 5, occurred_at: '2026-10-05T09:00:00.000Z' },
        { event_id: 3, task_id: 5, parent_task_id: null, event_type: 'added', old_points: null, new_points: 4, occurred_at: '2026-10-05T09:00:00.000Z' },
        { event_id: 4, task_id: 4, parent_task_id: 1, event_type: 'completed', old_points: null, new_points: 99, occurred_at: '2026-10-06T10:00:00.000Z' },
        { event_id: 5, task_id: 3, parent_task_id: null, event_type: 'added', old_points: null, new_points: 3, occurred_at: '2026-10-06T11:00:00.000Z' },
        { event_id: 6, task_id: 1, parent_task_id: null, event_type: 'completed', old_points: null, new_points: null, occurred_at: '2026-10-06T16:00:00.000Z' },
        { event_id: 7, task_id: 5, parent_task_id: null, event_type: 'removed', old_points: 4, new_points: null, occurred_at: '2026-10-07T12:00:00.000Z' },
        { event_id: 8, task_id: 3, parent_task_id: null, event_type: 'completed', old_points: null, new_points: null, occurred_at: '2026-10-08T15:00:00.000Z' },
      ],
    });

    expect(report.has_historical_events).toBe(true);
    // Committed at start: tasks 1 (5), 2 (5), 5 (4) = 14 SP
    expect(report.summary.committed_points).toBe(14);
    expect(report.summary.completed_points).toBe(8); // tasks 1 (5) + 3 (3), sub-task 4 ignored
    expect(report.summary.not_completed_points).toBe(5);
    expect(report.summary.removed_points).toBe(4);
    expect(report.summary.added_points).toBe(3);

    const addedCompleted = report.buckets.completed.find((t) => t.task_id === 3);
    expect(addedCompleted?.added_after_start).toBe(true);
    expect(report.buckets.completed.find((t) => t.task_id === 1)?.added_after_start).toBe(false);
    expect(report.buckets.removed.map((t) => t.task_id)).toEqual([5]);

    // 4 working days (Mon, Tue, Thu, Fri; Wed Oct 7 is holiday -> flat ideal line)
    const oct6 = report.burndown.find((p) => p.date === '2026-10-06' && p.label !== 'Start');
    const oct7 = report.burndown.find((p) => p.date === '2026-10-07');
    expect(oct7?.is_non_working).toBe(true);
    expect(oct7?.non_working_reason).toBe('Mid-Sprint Holiday');
    expect(oct7?.ideal_remaining).toBe(oct6?.ideal_remaining);
  });

  it('returns honesty fallback for pre-migration sprints and computes average velocity over last 7 sprints', () => {
    const legacy = buildSprintReport({
      sprint: { ...baseSprint, started_at: null },
      metric: 'points',
      holidays: [],
      currentTasks: [makeTask(10, 'completed', 5), makeTask(11, 'assigned', 3)],
      removedTasks: [],
      scopeEvents: [],
    });
    expect(legacy.has_historical_events).toBe(false);
    expect(legacy.burndown).toEqual([]);
    expect(legacy.summary.completed_points).toBe(5);

    const velocity = buildVelocityReport(
      Array.from({ length: 8 }, (_, idx) => ({
        sprint: { ...baseSprint, sprint_id: idx + 1, sprint_name: `S${idx + 1}` },
        scopeEvents: [
          {
            event_id: idx + 1,
            task_id: idx + 100,
            parent_task_id: null,
            event_type: 'added' as const,
            old_points: null,
            new_points: idx + 1,
            occurred_at: '2026-10-05T09:00:00.000Z',
          },
          {
            event_id: idx + 100,
            task_id: idx + 100,
            parent_task_id: null,
            event_type: 'completed' as const,
            old_points: null,
            new_points: null,
            occurred_at: '2026-10-08T12:00:00.000Z',
          },
        ],
        currentTasks: [makeTask(idx + 100, 'completed', idx + 1)],
        removedTasks: [],
      })),
    );

    expect(velocity.sprints).toHaveLength(7);
    expect(velocity.sprints[0].sprint_name).toBe('S2');
    // Completed SP across S2..S8 = 2+3+4+5+6+7+8 = 35 -> avg 5
    expect(velocity.average_velocity_points).toBe(5);
  });
});
