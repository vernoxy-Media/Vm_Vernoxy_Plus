import { Body, Controller, Headers, HttpCode, HttpStatus, Inject, Post, UnauthorizedException, UseInterceptors } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AttendanceAdminRepository } from '../domain/ports/attendance-admin.repository.port';
import { ATTENDANCE_TOKENS } from '../domain/ports/tokens';
import { readPunches } from './attendance-admin.controller';
import { AttendanceErrorInterceptor } from './attendance-error.interceptor';
import { DevicePunchesDto } from './dto/work-request.dto';

/** Where a fingerprint or face machine (or the program beside it) sends its punches. It signs in with its own key. */
@ApiTags('Attendance devices')
@UseInterceptors(AttendanceErrorInterceptor)
@Controller('attendance/device')
export class AttendanceDeviceController {
  constructor(@Inject(ATTENDANCE_TOKENS.ADMIN) private readonly admin: AttendanceAdminRepository) {}

  @Post('punches')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiHeader({ name: 'X-Device-Key', required: true })
  @ApiOperation({ summary: 'Send punches; sending the same punch again changes nothing' })
  async punches(@Headers('x-device-key') key: string | undefined, @Body() dto: DevicePunchesDto) {
    const device = key && key.length <= 200 ? await this.admin.deviceByKey(key) : null;
    if (!device) throw new UnauthorizedException('Unknown device key.');
    const { good, invalid } = readPunches(dto.punches);
    return { ...(await this.admin.importPunches(device, good)), received: dto.punches.length, invalid };
  }
}
