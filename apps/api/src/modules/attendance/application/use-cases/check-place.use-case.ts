import { AttendanceDomainError } from '../../domain/errors/attendance.errors';
import type { WorkRequestRepository } from '../../domain/ports/work-request.repository.port';
import { checkFence, type AttendanceRules, type FenceResult, type RequestKind } from '../../domain/services/attendance-rules';
import { KIND_LABEL } from '../../domain/services/work-request-rules';
import type { CheckInMode } from './punch-in.use-case';

export interface PunchPlace {
  latitude: number;
  longitude: number;
  accuracyM: number | null;
}
export interface PlaceDecision {
  mode: CheckInMode;
  fence: FenceResult | null;
}

const MODE: Record<'wfh' | 'remote' | 'on_duty', CheckInMode> = { wfh: 'Work From Home', remote: 'Remote', on_duty: 'On Duty' };

/** Whether today's work may be recorded as done from this place, and what the office radius says about it. */
export class CheckPlaceUseCase {
  constructor(private readonly requests: WorkRequestRepository) {}

  async execute(empId: number, date: string, wanted: 'office' | 'wfh' | 'remote' | undefined, at: PunchPlace | null): Promise<PlaceDecision> {
    const [rules, approved] = await Promise.all([this.requests.getRules(), this.requests.approvedPlace(empId, date)]);
    // Nothing chosen: the approved place of the day, else the office
    const kind = wanted ?? (approved as 'wfh' | 'remote' | 'on_duty' | null) ?? 'office';
    if (kind !== 'office') {
      if (kind !== approved) this.mayWithoutRequest(kind, rules, approved);
      return { mode: MODE[kind], fence: null };
    }
    return { mode: 'Web', fence: await this.office(rules, at) };
  }

  private mayWithoutRequest(kind: 'wfh' | 'remote' | 'on_duty', rules: AttendanceRules, approved: RequestKind | null): void {
    const label = KIND_LABEL[kind];
    if (kind !== 'on_duty') {
      if (!rules[kind].enabled) throw new AttendanceDomainError('KIND_OFF', `${label} is switched off. Please ask HR.`, 409);
      if (!rules[kind].needs_approval) return;
    }
    throw new AttendanceDomainError(
      'REQUEST_NEEDED',
      approved ? `Today is approved as ${KIND_LABEL[approved].toLowerCase()}, not ${label.toLowerCase()}.` : `${label} needs an approved request for today. Send the request first.`,
      409,
    );
  }

  private async office(rules: AttendanceRules, at: PunchPlace | null): Promise<FenceResult | null> {
    if (rules.geofence === 'off') return null;
    const offices = await this.requests.offices();
    if (!offices.length) return null;
    const fence = checkFence(at, offices);
    if (rules.geofence === 'block' && fence.check === 'missing') {
      throw new AttendanceDomainError('LOCATION_NEEDED', 'Your location is needed to clock in at the office. Allow location for this site in the browser and try again.', 409);
    }
    if (rules.geofence === 'block' && fence.check === 'outside') {
      const far = fence.distanceM! >= 1000 ? `${(fence.distanceM! / 1000).toFixed(1)} km` : `${fence.distanceM} m`;
      throw new AttendanceDomainError('OUTSIDE_OFFICE', `You are ${far} from ${fence.name}, outside the office area. Send a work-from-home or on-duty request if you work elsewhere today.`, 409);
    }
    return fence;
  }
}
