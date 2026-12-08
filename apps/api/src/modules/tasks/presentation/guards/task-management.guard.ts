import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
} from '@nestjs/common';
import { Request } from 'express';
import { ACCESS_POLICY_TOKEN, AccessPolicy } from '../../../auth/public-api';
import { ManagerScopeService } from '../../application/services/manager-scope.service';

export type TaskManagementRequest = Request & {
  /** Null for an Admin (every task); otherwise the Project Manager whose projects limit the request. */
  taskManagerId?: number | null;
};

const deny = (detail: string) =>
  new ForbiddenException({ type: 'about:blank', title: 'Forbidden', status: 403, code: 'FORBIDDEN', detail });

/** Task Management: the Admin for every task, a Project Manager for the tasks of their own projects. */
@Injectable()
export class TaskManagementGuard implements CanActivate {
  constructor(
    @Inject(ACCESS_POLICY_TOKEN)
    private readonly accessPolicy: AccessPolicy,
    private readonly managerScope: ManagerScopeService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<TaskManagementRequest>();
    const user = request.user;

    if (!user || !user.emp_id) throw deny('Access denied: Authentication required');

    if (await this.accessPolicy.canManageTasks(user.emp_id)) {
      request.taskManagerId = null;
      return true;
    }

    if ((await this.managerScope.listManagedProjects(user.emp_id)).length > 0) {
      request.taskManagerId = user.emp_id;
      return true;
    }

    throw deny('Access denied: Task administrator or Project Manager privileges required');
  }
}
