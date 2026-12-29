import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, catchError, throwError } from 'rxjs';
import { mapAttendanceErrorToHttp } from './attendance-error.mapper';

/** Turns the attendance errors of a whole controller into HTTP answers, so no method needs its own try/catch. */
@Injectable()
export class AttendanceErrorInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(catchError((err) => throwError(() => mapAttendanceErrorToHttp(err))));
  }
}
