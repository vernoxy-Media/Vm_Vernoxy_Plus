export type Lang = 'en' | 'hi' | 'gu';

/** Who a topic is for. The assistant never explains a screen to somebody who cannot open it. */
export type TopicAccess = 'all' | 'manager' | 'project_manager' | 'sales' | 'campaigns' | 'admin';

/** The person's own data that the server can look up. It is never sent to an AI service. */
export const LIVE_TOOLS = ['leave_balance', 'leave_requests', 'my_tasks', 'attendance_today'] as const;
export type LiveTool = (typeof LIVE_TOOLS)[number];

export interface HelpTopic {
  id: string;
  module: string;
  access: TopicAccess;
  /** The screen the answer is about. */
  path: string;
  /**
   * How people ask it. The first one of each language is shown in the list of questions.
   * `hi` holds Hinglish and Devanagari, `gu` holds Gujarati script and Gujarati in English letters.
   */
  questions: Record<Lang, string[]>;
  /** `hi` is written in Hinglish, the way the team writes it. Button names stay as they are on the screen. */
  answer: Record<Lang, string>;
  live?: LiveTool;
}

export interface Viewer {
  emp_id: number;
  is_admin: boolean;
  is_manager: boolean;
  is_project_manager: boolean;
  is_sales: boolean;
}

export function canSeeTopic(access: TopicAccess, v: Viewer): boolean {
  if (access === 'all' || v.is_admin) return true;
  if (access === 'manager') return v.is_manager;
  if (access === 'project_manager') return v.is_project_manager;
  if (access === 'sales') return v.is_sales;
  if (access === 'campaigns') return v.is_sales || v.is_project_manager;
  return false;
}
