import type { DayPlan } from '../services/day-plan';

export interface PlanLookup {
  plan(empId: number, date: string): DayPlan;
  holiday(date: string): string | null;
}

export interface DayPlanRepository {
  /** The shift, hours and excused time of these people for every day of the range. */
  load(empIds: number[], from: string, to: string): Promise<PlanLookup>;
}
