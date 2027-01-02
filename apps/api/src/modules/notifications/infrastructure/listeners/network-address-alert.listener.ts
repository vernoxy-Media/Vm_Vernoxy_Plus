import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { NetworkAccessService } from '../../../auth/public-api';
import { CreateNotificationUseCase } from '../../application/use-cases/create-notification.use-case';

/**
 * Tells the Admins when several people are blocked from one unknown address: the office most likely moved to its backup
 * internet line. An Admin can sign in from anywhere, so they can add the address while everybody else is locked out.
 */
@Injectable()
export class NetworkAddressAlertListener implements OnModuleInit {
  private readonly logger = new Logger(NetworkAddressAlertListener.name);

  constructor(
    @Inject(NetworkAccessService) private readonly networkAccess: NetworkAccessService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CreateNotificationUseCase) private readonly notifications: CreateNotificationUseCase,
  ) {}

  onModuleInit() {
    this.networkAccess.onSharedAddressBlocked((found) => {
      void this.tellAdmins(found).catch((err: unknown) =>
        this.logger.error(`Could not tell the Admins about a blocked office address: ${err instanceof Error ? err.message : String(err)}`),
      );
    });
  }

  private async tellAdmins({ network, people }: { network: string; people: number }): Promise<void> {
    const admins = await this.prisma.employees.findMany({
      where: { deleted_at: null, status: 'Active', roles_employees_role_idToroles: { is_admin: true } },
      select: { emp_id: true },
    });
    await this.notifications.executeMany(
      admins.map(({ emp_id }) => ({
        recipient_id: emp_id,
        kind: 'network_address_unknown',
        title: 'Employees are blocked from a new IP address',
        body: `${people} employees were blocked from ${network} in the last 30 minutes. If this is an office line, such as the backup internet, add it in Settings, Network access.`,
        entity_type: 'NETWORK_ACCESS',
      })),
    );
  }
}
