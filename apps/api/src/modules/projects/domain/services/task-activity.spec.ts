import { describeTaskEvent } from './task-activity';

describe('describeTaskEvent', () => {
  it('names the stage a task moved to', () => {
    expect(describeTaskEvent('TED-1', 'Stage changed to completed', { from_stage: 'requested', to_stage: 'completed' })).toBe('TED-1: moved to Done');
  });
  it('keeps the reason that was given', () => {
    expect(describeTaskEvent('TED-1', 'Waiting for the client', { from_stage: 'in_progress', to_stage: 'hold' })).toBe('TED-1: moved to On Hold. Waiting for the client');
  });
  it('shows any other event as it was recorded', () => {
    expect(describeTaskEvent('TED-1', 'Task created', { to_stage: 'assigned' })).toBe('TED-1: Task created');
    expect(describeTaskEvent('TED-1', null, null)).toBe('TED-1: Updated');
  });
});
