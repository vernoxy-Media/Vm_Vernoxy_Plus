import { filtersIn, isHowTo, keyIn, projectIn } from './question-parts';

describe('question parts', () => {
  it.each(['How do I start a bug?', 'bug kaise report karu', 'bug kahan dikhega', 'password change karna hai', 'મારે રજા જોઈએ છે', 'ટાસ્ક કેવી રીતે બનાવવો', 'start work on a bug'])('"%s" wants a guide', (q) => expect(isHowTo(q)).toBe(true));
  it.each(['which bug is my running bug ?', 'mere kitne bugs hai', 'who is working on VP-8', 'show my tasks', 'મારા bugs બતાવો', 'how many tasks are open'])('"%s" wants data', (q) => expect(isHowTo(q)).toBe(false));

  it('finds a key, and nothing that only has a dash', () => {
    expect(keyIn('status of vp-8?')).toBe('VP-8');
    expect(keyIn('TSK-2026-0016 kiske paas hai')).toBe('TSK-2026-0016');
    expect(keyIn('follow-up kab hai')).toBeNull();
    expect(keyIn('2026-12-31 ki attendance')).toBeNull();
  });

  it('reads the filters', () => {
    expect(filtersIn('my overdue high priority bugs')).toEqual(['overdue', 'high']);
    expect(filtersIn('is hafte ke tasks')).toEqual(['week']);
    expect(filtersIn('What are my tasks today?')).toEqual([]);
    expect(filtersIn('tasks due today')).toEqual(['today']);
    expect(filtersIn('completed tasks')).toEqual(['done']);
  });

  it('takes a project only when the question is about it', () => {
    const names = ['Website', 'Website Redesign', 'Attendance', 'HR'];
    expect(projectIn('website redesign bugs', names)).toEqual({ name: 'Website Redesign', about: 'bugs', filters: [] });
    expect(projectIn('What is my attendance today?', names)).toBeNull();
    expect(projectIn('attendance project ka status', names)).toEqual({ name: 'Attendance', about: 'project', filters: [] });
    expect(projectIn('HR ka status', names)).toBeNull();
    // Words of the name are not filters
    expect(projectIn('High Court ke overdue bugs', ['High Court'])).toEqual({ name: 'High Court', about: 'bugs', filters: ['overdue'] });
    expect(projectIn('website redesign ka quotation kisne bheja', names)).toBeNull();
  });
});
