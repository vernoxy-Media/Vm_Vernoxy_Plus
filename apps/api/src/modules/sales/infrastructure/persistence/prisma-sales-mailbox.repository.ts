import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { EmailSender, MailboxRecord, SalesMailboxRepositoryPort } from '../../application/ports/sales-email.port';

const sql = Prisma.sql;

@Injectable()
export class PrismaSalesMailboxRepository implements SalesMailboxRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async get(empId: number) {
    const rows = await this.prisma.$queryRaw<MailboxRecord[]>(sql`
      SELECT emp_id, email, secret_enc, status, last_error, connected_at FROM employee_mailboxes WHERE emp_id = ${empId}`);
    return rows[0] ?? null;
  }

  async employee(empId: number) {
    const rows = await this.prisma.$queryRaw<EmailSender[]>(sql`SELECT emp_id, name, email FROM employees WHERE emp_id = ${empId}`);
    return rows[0];
  }

  async connect(empId: number, email: string, secretEnc: string) {
    await this.prisma.$transaction([
      this.prisma.$executeRaw(sql`
        INSERT INTO employee_mailboxes AS x (emp_id, email, secret_enc) VALUES (${empId}, ${email}, ${secretEnc})
        ON CONFLICT (emp_id) DO UPDATE SET email = EXCLUDED.email, secret_enc = EXCLUDED.secret_enc, status = 'Connected', last_error = NULL,
               connected_at = clock_timestamp(), disconnected_at = NULL, updated_at = clock_timestamp()`),
      this.log(empId, 'MAILBOX_CONNECTED', `Connected ${email}`),
    ]);
  }

  async needsReconnect(empId: number, reason: string) {
    await this.prisma.$executeRaw(sql`
      UPDATE employee_mailboxes SET status = 'Reconnect needed', last_error = ${reason.slice(0, 500)}, updated_at = clock_timestamp()
       WHERE emp_id = ${empId} AND status = 'Connected'`);
  }

  async disconnect(empId: number) {
    const n = await this.prisma.$executeRaw(sql`
      UPDATE employee_mailboxes SET status = 'Disconnected', secret_enc = NULL, last_error = NULL, disconnected_at = clock_timestamp(), updated_at = clock_timestamp()
       WHERE emp_id = ${empId} AND status <> 'Disconnected'`);
    if (n > 0) await this.log(empId, 'MAILBOX_DISCONNECTED', 'Disconnected the email account');
  }

  private log(empId: number, event: string, summary: string) {
    return this.prisma.activity_logs.create({ data: { entity_type: 'EMPLOYEE_MAILBOX', entity_id: empId, event, summary, performed_by: empId } });
  }
}
