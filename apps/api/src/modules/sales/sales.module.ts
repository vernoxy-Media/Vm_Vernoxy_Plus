import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuthModule } from '../auth/auth.module';
import { AttachmentsModule } from '../attachments/public-api';
import { NotificationsModule, CreateNotificationUseCase } from '../notifications/public-api';
import { CalendarModule } from '../calendar/public-api';
import {
  DATA_TRANSFER_TOKENS,
  DataTransferModule,
  ExcelJsSpreadsheetAdapter,
  CsvSpreadsheetAdapter,
  FileInspectionService,
  TransferJobRepository,
} from '../data-transfer/public-api';
import { StorageModule, STORAGE_TOKENS, FileStoragePort } from '../storage/public-api';

import {
  SALES_ACCESS_POLICY_PORT_TOKEN,
} from './application/ports/sales-access-policy.port';
import {
  SALES_COMPANY_REPOSITORY_PORT_TOKEN,
  SalesCompanyRepositoryPort,
} from './application/ports/sales-company.repository.port';

import { SALES_LEAD_REPOSITORY_PORT_TOKEN, SalesLeadRepositoryPort } from './application/ports/sales-lead.repository.port';
import { SALES_NOTIFIER_PORT_TOKEN, SalesNotifierPort } from './application/ports/sales-notifier.port';
import { SALES_WORK_REPOSITORY_PORT_TOKEN, SalesWorkRepositoryPort } from './application/ports/sales-work.repository.port';
import { SALES_CONTACT_REPOSITORY_PORT_TOKEN, SalesContactRepositoryPort } from './application/ports/sales-contact.repository.port';
import { PrismaSalesWorkRepository } from './infrastructure/persistence/prisma-sales-work.repository';
import { PrismaSalesContactRepository } from './infrastructure/persistence/prisma-sales-contact.repository';
import { SALES_FOLLOW_UP_REPOSITORY_PORT_TOKEN, SalesFollowUpRepositoryPort } from './application/ports/sales-follow-up.repository.port';
import { SALES_UNIT_OF_WORK_PORT_TOKEN, SalesUnitOfWorkPort } from './application/ports/sales-unit-of-work.port';
import { SALES_CALENDAR_PORT_TOKEN, SalesCalendarPort } from './application/ports/sales-calendar.port';
import { PrismaSalesFollowUpRepository } from './infrastructure/persistence/prisma-sales-follow-up.repository';
import { PrismaSalesUnitOfWork } from './infrastructure/persistence/prisma-sales-unit-of-work';
import { CalendarSalesCalendarAdapter } from './infrastructure/adapters/calendar-sales-calendar.adapter';
import { FollowUpJobRunner } from './infrastructure/jobs/follow-up-job.runner';
import { SALES_CLIENT_REPOSITORY_PORT_TOKEN, SalesClientRepositoryPort } from './application/ports/sales-client.repository.port';
import { PrismaSalesClientRepository } from './infrastructure/persistence/prisma-sales-client.repository';
import { PrismaSalesLeadRepository } from './infrastructure/persistence/prisma-sales-lead.repository';
import { NotificationsSalesNotifierAdapter } from './infrastructure/adapters/notifications-sales-notifier.adapter';
import { PrismaSalesCompanyRepository } from './infrastructure/persistence/prisma-sales-company.repository';
import { PrismaSalesAccessPolicyAdapter } from './infrastructure/adapters/prisma-sales-access-policy.adapter';

import { SalesCompanyController } from './presentation/controllers/sales-company.controller';
import { SalesLeadController, SalesConvertToLeadController } from './presentation/controllers/sales-lead.controller';
import {
  SalesActivityController,
  SalesLeadStatusController,
  SalesContactController,
  SalesAddressController,
} from './presentation/controllers/sales-work.controller';
import { SalesFollowUpController } from './presentation/controllers/sales-follow-up.controller';
import { SalesJobsController } from './presentation/controllers/sales-jobs.controller';
import { CronSecretGuard } from './presentation/guards/cron-secret.guard';
import { SalesClientController } from './presentation/controllers/sales-client.controller';
import { SalesAccessGuard } from './presentation/guards/sales-access.guard';

import { CreateSalesCompanyUseCase } from './application/use-cases/create-sales-company.use-case';
import { UpdateSalesCompanyUseCase } from './application/use-cases/update-sales-company.use-case';
import { ListSalesCompaniesUseCase } from './application/use-cases/list-sales-companies.use-case';
import { GetSalesCompanyUseCase } from './application/use-cases/get-sales-company.use-case';
import { CheckSalesCompanyDuplicatesUseCase } from './application/use-cases/check-sales-company-duplicates.use-case';
import { DeleteSalesCompanyUseCase } from './application/use-cases/delete-sales-company.use-case';
import { GetSalesMastersUseCase } from './application/use-cases/get-sales-masters.use-case';
import { ConvertCompanyToLeadUseCase } from './application/use-cases/convert-company-to-lead.use-case';
import { GetLeadFormUseCase } from './application/use-cases/get-lead-form.use-case';
import { ListLeadsUseCase, GetLeadBoardUseCase } from './application/use-cases/list-leads.use-case';
import { GetLeadUseCase, GetLeadMastersUseCase } from './application/use-cases/get-lead.use-case';
import { LeadActivityUseCases } from './application/use-cases/lead-activity.use-cases';
import { LeadStatusUseCases } from './application/use-cases/lead-status.use-cases';
import { ContactUseCases } from './application/use-cases/contact.use-cases';
import { AddressUseCases } from './application/use-cases/address.use-cases';
import { SALES_ADDRESS_REPOSITORY_PORT_TOKEN, SalesAddressRepositoryPort } from './application/ports/sales-address.repository.port';
import { PrismaSalesAddressRepository } from './infrastructure/persistence/prisma-sales-address.repository';
import { FollowUpUseCases } from './application/use-cases/follow-up.use-cases';
import { FollowUpJobs } from './application/use-cases/follow-up-jobs.use-case';
import { ClientUseCases } from './application/use-cases/client.use-cases';
import { SALES_REPORT_REPOSITORY_PORT_TOKEN, SalesReportRepositoryPort } from './application/ports/sales-report.repository.port';
import { PrismaSalesReportRepository } from './infrastructure/persistence/prisma-sales-report.repository';
import { SalesReportUseCases } from './application/use-cases/sales-report.use-cases';
import { SalesReportController } from './presentation/controllers/sales-report.controller';
import { ExcelJsCompanyCallReportAdapter } from './infrastructure/adapters/exceljs-company-call-report.adapter';
import { ImportUseCases } from './application/use-cases/import.use-cases';
import { ExportUseCases } from './application/use-cases/export.use-cases';
import { SalesRightsUseCases } from './application/use-cases/rights.use-cases';
import { ListSalesCompaniesUseCase as ListCompaniesForExport } from './application/use-cases/list-sales-companies.use-case';
import { SALES_IMPORT_REPOSITORY_PORT_TOKEN, SalesImportRepositoryPort } from './application/ports/sales-import.repository.port';
import { SALES_IMPORT_TEMPLATE_PORT_TOKEN, SalesImportTemplatePort } from './application/ports/sales-import-template.port';
import { SALES_EXPORT_REPOSITORY_PORT_TOKEN, SalesExportRepositoryPort } from './application/ports/sales-export.repository.port';
import { SALES_RIGHTS_REPOSITORY_PORT_TOKEN, SalesRightsRepositoryPort } from './application/ports/sales-rights.repository.port';
import { PrismaSalesImportRepository } from './infrastructure/persistence/prisma-sales-import.repository';
import { SALES_IMPORT_HISTORY_REPOSITORY_PORT_TOKEN, SalesImportHistoryRepositoryPort } from './application/ports/sales-import-history.repository.port';
import { PrismaSalesImportHistoryRepository } from './infrastructure/persistence/prisma-sales-import-history.repository';
import { PrismaSalesExportRepository } from './infrastructure/persistence/prisma-sales-export.repository';
import { PrismaSalesRightsRepository } from './infrastructure/persistence/prisma-sales-rights.repository';
import { ExcelJsSalesImportTemplateAdapter } from './infrastructure/adapters/exceljs-sales-import-template.adapter';
import { SalesImportExportController } from './presentation/controllers/sales-import-export.controller';
import { SalesDashboardController } from './presentation/controllers/sales-dashboard.controller';
import { SalesDashboardUseCases } from './application/use-cases/sales-dashboard.use-cases';
import { SalesDashboardRepositoryPort } from './application/ports/sales-dashboard.repository.port';
import { PrismaSalesDashboardRepository } from './infrastructure/persistence/prisma-sales-dashboard.repository';
import { SALES_CAMPAIGN_REPOSITORY_PORT_TOKEN, SalesCampaignRepositoryPort } from './application/ports/sales-campaign.repository.port';
import { PrismaSalesCampaignRepository } from './infrastructure/persistence/prisma-sales-campaign.repository';
import { CampaignUseCases } from './application/use-cases/campaign.use-cases';
import { SALES_CAMPAIGN_WORK_REPOSITORY_PORT_TOKEN, SalesCampaignWorkRepositoryPort } from './application/ports/sales-campaign-work.repository.port';
import { PrismaSalesCampaignWorkRepository } from './infrastructure/persistence/prisma-sales-campaign-work.repository';
import { CampaignWorkUseCases } from './application/use-cases/campaign-work.use-cases';
import { CampaignAccessGuard } from './presentation/guards/campaign-access.guard';
import { SALES_DOCUMENT_FILE_PORT_TOKEN, SALES_DOCUMENT_REPOSITORY_PORT_TOKEN, SalesDocumentFilePort, SalesDocumentRepositoryPort } from './application/ports/sales-document.repository.port';
import { DocumentUseCases } from './application/use-cases/document.use-cases';
import { PrismaSalesDocumentRepository } from './infrastructure/persistence/prisma-sales-document.repository';
import { AttachmentSalesDocumentFileAdapter } from './infrastructure/adapters/attachment-sales-document-file.adapter';
import {
  MAIL_SERVER_PORT_TOKEN, MAILBOX_SECRET_PORT_TOKEN, MailboxSecretPort, MailServerPort, SALES_CAMPAIGN_EMAIL_REPOSITORY_PORT_TOKEN, SALES_EMAIL_TEMPLATE_REPOSITORY_PORT_TOKEN,
  SALES_MAILBOX_REPOSITORY_PORT_TOKEN, SalesCampaignEmailRepositoryPort, SalesEmailTemplateRepositoryPort, SalesMailboxRepositoryPort,
} from './application/ports/sales-email.port';
import { CampaignEmailUseCases } from './application/use-cases/campaign-email.use-cases';
import { EmailTemplateUseCases } from './application/use-cases/email-template.use-cases';
import { MailboxUseCases } from './application/use-cases/mailbox.use-cases';
import { PrismaSalesCampaignEmailRepository } from './infrastructure/persistence/prisma-sales-campaign-email.repository';
import { PrismaSalesEmailTemplateRepository } from './infrastructure/persistence/prisma-sales-email-template.repository';
import { PrismaSalesMailboxRepository } from './infrastructure/persistence/prisma-sales-mailbox.repository';
import { AesMailboxSecretAdapter } from './infrastructure/adapters/aes-mailbox-secret.adapter';
import { SmtpMailServerAdapter } from './infrastructure/adapters/smtp-mail-server.adapter';
import { MyMailboxController, SalesCampaignEmailController, SalesEmailTemplateController } from './presentation/controllers/sales-email.controller';
import { SALES_WHATSAPP_REPOSITORY_PORT_TOKEN, SALES_WHATSAPP_TEMPLATE_REPOSITORY_PORT_TOKEN, SalesWhatsAppRepositoryPort, SalesWhatsAppTemplateRepositoryPort, WHATSAPP_SERVER_PORT_TOKEN, WhatsAppServerPort } from './application/ports/sales-whatsapp.port';
import { CampaignWhatsAppUseCases } from './application/use-cases/campaign-whatsapp.use-cases';
import { WhatsAppAccountUseCases } from './application/use-cases/whatsapp-account.use-cases';
import { WhatsAppTemplateUseCases } from './application/use-cases/whatsapp-template.use-cases';
import { WhatsAppWebhookUseCases } from './application/use-cases/whatsapp-webhook.use-cases';
import { PrismaSalesWhatsAppRepository } from './infrastructure/persistence/prisma-sales-whatsapp.repository';
import { PrismaSalesWhatsAppTemplateRepository } from './infrastructure/persistence/prisma-sales-whatsapp-template.repository';
import { MetaWhatsAppServerAdapter } from './infrastructure/adapters/meta-whatsapp-server.adapter';
import { SalesCampaignWhatsAppController, SalesWhatsAppAccountController, SalesWhatsAppTemplateController, WhatsAppWebhookController } from './presentation/controllers/sales-whatsapp.controller';
import { SalesDocumentController } from './presentation/controllers/sales-document.controller';
import { SalesCampaignAccessController, SalesCampaignController } from './presentation/controllers/sales-campaign.controller';
import {
  QUOTATION_TEMPLATE_REPOSITORY_PORT_TOKEN,
  QuotationTemplateRepositoryPort,
} from './application/ports/quotation-template.repository.port';
import { PrismaQuotationTemplateRepository } from './infrastructure/persistence/prisma-quotation-template.repository';
import { QuotationTemplateUseCases } from './application/use-cases/quotation-template.use-cases';
import { QuotationTemplateController } from './presentation/controllers/quotation-template.controller';
import { ProjectsModule, GetProjectsUseCase, GetProjectDetailUseCase } from '../projects/public-api';
import { QUOTATION_REPOSITORY_PORT_TOKEN, QuotationRepositoryPort } from './application/ports/quotation.repository.port';
import { PrismaQuotationRepository } from './infrastructure/persistence/prisma-quotation.repository';
import { QuotationUseCases } from './application/use-cases/quotation.use-cases';
import { QuotationController, LeadQuotationController, QuotationPdfController } from './presentation/controllers/quotation.controller';
import { QuotationPdfTokenService } from './infrastructure/pdf/quotation-pdf-token.service';
import { QuotationPdfService } from './infrastructure/pdf/quotation-pdf.service';
import { QuotationDocxService } from './infrastructure/docx/quotation-docx.service';

const useCase = <T>(cls: new (repo: SalesCompanyRepositoryPort) => T) => ({
  provide: cls,
  inject: [SALES_COMPANY_REPOSITORY_PORT_TOKEN],
  useFactory: (repo: SalesCompanyRepositoryPort) => new cls(repo),
});

const leadUseCase = <T>(cls: new (repo: SalesLeadRepositoryPort) => T) => ({
  provide: cls,
  inject: [SALES_LEAD_REPOSITORY_PORT_TOKEN],
  useFactory: (repo: SalesLeadRepositoryPort) => new cls(repo),
});

@Module({
  imports: [PrismaModule, AuthModule, NotificationsModule, CalendarModule, DataTransferModule, StorageModule, ProjectsModule, AttachmentsModule],
  controllers: [
    SalesCompanyController,
    SalesLeadController,
    SalesConvertToLeadController,
    SalesActivityController,
    SalesLeadStatusController,
    SalesContactController,
    SalesAddressController,
    SalesFollowUpController,
    SalesJobsController,
    SalesClientController,
    SalesReportController,
    SalesImportExportController,
    SalesDashboardController,
    SalesCampaignAccessController,
    SalesCampaignController,
    SalesDocumentController,
    MyMailboxController,
    SalesEmailTemplateController,
    SalesCampaignEmailController,
    SalesWhatsAppAccountController,
    SalesWhatsAppTemplateController,
    SalesCampaignWhatsAppController,
    WhatsAppWebhookController,
    QuotationTemplateController,
    QuotationController,
    LeadQuotationController,
    QuotationPdfController,
  ],
  providers: [
    { provide: SalesDashboardRepositoryPort, useClass: PrismaSalesDashboardRepository },
    SalesDashboardUseCases,
    { provide: SALES_CAMPAIGN_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesCampaignRepository },
    {
      provide: CampaignUseCases,
      inject: [SALES_CAMPAIGN_REPOSITORY_PORT_TOKEN],
      useFactory: (repo: SalesCampaignRepositoryPort) => new CampaignUseCases(repo),
    },
    { provide: SALES_COMPANY_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesCompanyRepository },
    { provide: SALES_CAMPAIGN_WORK_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesCampaignWorkRepository },
    {
      provide: CampaignWorkUseCases,
      inject: [SALES_CAMPAIGN_REPOSITORY_PORT_TOKEN, SALES_CAMPAIGN_WORK_REPOSITORY_PORT_TOKEN, SALES_CALENDAR_PORT_TOKEN],
      useFactory: (campaigns: SalesCampaignRepositoryPort, work: SalesCampaignWorkRepositoryPort, calendar: SalesCalendarPort) => new CampaignWorkUseCases(campaigns, work, calendar),
    },
    { provide: SALES_DOCUMENT_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesDocumentRepository },
    { provide: SALES_DOCUMENT_FILE_PORT_TOKEN, useClass: AttachmentSalesDocumentFileAdapter },
    {
      provide: DocumentUseCases,
      inject: [SALES_DOCUMENT_REPOSITORY_PORT_TOKEN, SALES_DOCUMENT_FILE_PORT_TOKEN],
      useFactory: (repo: SalesDocumentRepositoryPort, files: SalesDocumentFilePort) => new DocumentUseCases(repo, files),
    },
    { provide: SALES_MAILBOX_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesMailboxRepository },
    { provide: SALES_EMAIL_TEMPLATE_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesEmailTemplateRepository },
    { provide: SALES_CAMPAIGN_EMAIL_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesCampaignEmailRepository },
    { provide: MAILBOX_SECRET_PORT_TOKEN, useClass: AesMailboxSecretAdapter },
    { provide: MAIL_SERVER_PORT_TOKEN, useClass: SmtpMailServerAdapter },
    {
      provide: MailboxUseCases,
      inject: [SALES_MAILBOX_REPOSITORY_PORT_TOKEN, MAILBOX_SECRET_PORT_TOKEN, MAIL_SERVER_PORT_TOKEN],
      useFactory: (repo: SalesMailboxRepositoryPort, secret: MailboxSecretPort, server: MailServerPort) => new MailboxUseCases(repo, secret, server),
    },
    {
      provide: EmailTemplateUseCases,
      inject: [SALES_EMAIL_TEMPLATE_REPOSITORY_PORT_TOKEN],
      useFactory: (repo: SalesEmailTemplateRepositoryPort) => new EmailTemplateUseCases(repo),
    },
    {
      provide: CampaignEmailUseCases,
      inject: [
        SALES_CAMPAIGN_REPOSITORY_PORT_TOKEN, SALES_CAMPAIGN_WORK_REPOSITORY_PORT_TOKEN, SALES_CAMPAIGN_EMAIL_REPOSITORY_PORT_TOKEN, SALES_EMAIL_TEMPLATE_REPOSITORY_PORT_TOKEN,
        SALES_MAILBOX_REPOSITORY_PORT_TOKEN, MailboxUseCases, MAIL_SERVER_PORT_TOKEN, SALES_DOCUMENT_FILE_PORT_TOKEN,
      ],
      useFactory: (
        campaigns: SalesCampaignRepositoryPort,
        work: SalesCampaignWorkRepositoryPort,
        emails: SalesCampaignEmailRepositoryPort,
        templates: SalesEmailTemplateRepositoryPort,
        people: SalesMailboxRepositoryPort,
        mailbox: MailboxUseCases,
        server: MailServerPort,
        files: SalesDocumentFilePort,
      ) => new CampaignEmailUseCases(campaigns, work, emails, templates, people, mailbox, server, files, Number(process.env.MAILBOX_DAILY_LIMIT) || 200),
    },
    { provide: SALES_WHATSAPP_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesWhatsAppRepository },
    { provide: SALES_WHATSAPP_TEMPLATE_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesWhatsAppTemplateRepository },
    { provide: WHATSAPP_SERVER_PORT_TOKEN, useClass: MetaWhatsAppServerAdapter },
    {
      provide: WhatsAppAccountUseCases,
      inject: [SALES_WHATSAPP_REPOSITORY_PORT_TOKEN, MAILBOX_SECRET_PORT_TOKEN, WHATSAPP_SERVER_PORT_TOKEN],
      useFactory: (repo: SalesWhatsAppRepositoryPort, secret: MailboxSecretPort, server: WhatsAppServerPort) => new WhatsAppAccountUseCases(repo, secret, server),
    },
    {
      provide: WhatsAppTemplateUseCases,
      inject: [SALES_WHATSAPP_TEMPLATE_REPOSITORY_PORT_TOKEN, SALES_EMAIL_TEMPLATE_REPOSITORY_PORT_TOKEN, SALES_DOCUMENT_FILE_PORT_TOKEN, WhatsAppAccountUseCases, WHATSAPP_SERVER_PORT_TOKEN],
      useFactory: (repo: SalesWhatsAppTemplateRepositoryPort, documents: SalesEmailTemplateRepositoryPort, files: SalesDocumentFilePort, account: WhatsAppAccountUseCases, server: WhatsAppServerPort) =>
        new WhatsAppTemplateUseCases(repo, documents, files, account, server),
    },
    {
      provide: CampaignWhatsAppUseCases,
      inject: [
        SALES_CAMPAIGN_REPOSITORY_PORT_TOKEN, SALES_CAMPAIGN_WORK_REPOSITORY_PORT_TOKEN, SALES_WHATSAPP_REPOSITORY_PORT_TOKEN, SALES_WHATSAPP_TEMPLATE_REPOSITORY_PORT_TOKEN,
        SALES_EMAIL_TEMPLATE_REPOSITORY_PORT_TOKEN, SALES_MAILBOX_REPOSITORY_PORT_TOKEN, SALES_DOCUMENT_FILE_PORT_TOKEN, WhatsAppAccountUseCases, WHATSAPP_SERVER_PORT_TOKEN,
      ],
      useFactory: (
        campaigns: SalesCampaignRepositoryPort,
        work: SalesCampaignWorkRepositoryPort,
        messages: SalesWhatsAppRepositoryPort,
        templates: SalesWhatsAppTemplateRepositoryPort,
        documents: SalesEmailTemplateRepositoryPort,
        people: SalesMailboxRepositoryPort,
        files: SalesDocumentFilePort,
        account: WhatsAppAccountUseCases,
        server: WhatsAppServerPort,
      ) => new CampaignWhatsAppUseCases(campaigns, work, messages, templates, documents, people, files, account, server),
    },
    {
      provide: WhatsAppWebhookUseCases,
      inject: [WhatsAppAccountUseCases, SALES_WHATSAPP_REPOSITORY_PORT_TOKEN, SALES_WHATSAPP_TEMPLATE_REPOSITORY_PORT_TOKEN, CampaignWhatsAppUseCases, SALES_NOTIFIER_PORT_TOKEN],
      useFactory: (account: WhatsAppAccountUseCases, messages: SalesWhatsAppRepositoryPort, templates: SalesWhatsAppTemplateRepositoryPort, sending: CampaignWhatsAppUseCases, notifier: SalesNotifierPort) =>
        new WhatsAppWebhookUseCases(account, messages, templates, sending, notifier),
    },
    { provide: SALES_ACCESS_POLICY_PORT_TOKEN, useClass: PrismaSalesAccessPolicyAdapter },
    { provide: SALES_LEAD_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesLeadRepository },
    { provide: SALES_REPORT_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesReportRepository },
    {
      provide: SalesReportUseCases,
      inject: [SALES_REPORT_REPOSITORY_PORT_TOKEN, SalesRightsUseCases],
      useFactory: (repo: SalesReportRepositoryPort, rights: SalesRightsUseCases) =>
        new SalesReportUseCases(repo, new ExcelJsCompanyCallReportAdapter(), rights),
    },
    {
      provide: SALES_NOTIFIER_PORT_TOKEN,
      inject: [CreateNotificationUseCase, PrismaService],
      useFactory: (create: CreateNotificationUseCase, prisma: PrismaService) =>
        new NotificationsSalesNotifierAdapter(create, prisma),
    },
    { provide: SALES_WORK_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesWorkRepository },
    { provide: SALES_CONTACT_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesContactRepository },
    { provide: SALES_CLIENT_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesClientRepository },
    { provide: SALES_FOLLOW_UP_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesFollowUpRepository },
    { provide: SALES_UNIT_OF_WORK_PORT_TOKEN, useClass: PrismaSalesUnitOfWork },
    { provide: SALES_CALENDAR_PORT_TOKEN, useClass: CalendarSalesCalendarAdapter },
    { provide: SALES_IMPORT_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesImportRepository },
    { provide: SALES_EXPORT_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesExportRepository },
    { provide: SALES_RIGHTS_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesRightsRepository },
    { provide: SALES_IMPORT_TEMPLATE_PORT_TOKEN, useClass: ExcelJsSalesImportTemplateAdapter },
    SalesAccessGuard,
    CampaignAccessGuard,
    CronSecretGuard,
    useCase(CreateSalesCompanyUseCase),
    useCase(UpdateSalesCompanyUseCase),
    useCase(ListSalesCompaniesUseCase),
    useCase(GetSalesCompanyUseCase),
    useCase(CheckSalesCompanyDuplicatesUseCase),
    useCase(DeleteSalesCompanyUseCase),
    useCase(GetSalesMastersUseCase),
    leadUseCase(GetLeadFormUseCase),
    leadUseCase(ListLeadsUseCase),
    leadUseCase(GetLeadBoardUseCase),
    leadUseCase(GetLeadUseCase),
    leadUseCase(GetLeadMastersUseCase),
    {
      provide: LeadActivityUseCases,
      inject: [SALES_WORK_REPOSITORY_PORT_TOKEN],
      useFactory: (work: SalesWorkRepositoryPort) => new LeadActivityUseCases(work),
    },
    {
      provide: LeadStatusUseCases,
      inject: [SALES_WORK_REPOSITORY_PORT_TOKEN, SALES_LEAD_REPOSITORY_PORT_TOKEN, SALES_NOTIFIER_PORT_TOKEN],
      useFactory: (work: SalesWorkRepositoryPort, leads: SalesLeadRepositoryPort, notifier: SalesNotifierPort) =>
        new LeadStatusUseCases(work, leads, notifier),
    },
    {
      provide: FollowUpUseCases,
      inject: [
        SALES_FOLLOW_UP_REPOSITORY_PORT_TOKEN,
        SALES_WORK_REPOSITORY_PORT_TOKEN,
        LeadActivityUseCases,
        LeadStatusUseCases,
        SALES_UNIT_OF_WORK_PORT_TOKEN,
        SALES_NOTIFIER_PORT_TOKEN,
        SALES_CALENDAR_PORT_TOKEN,
      ],
      useFactory: (
        repo: SalesFollowUpRepositoryPort,
        work: SalesWorkRepositoryPort,
        activity: LeadActivityUseCases,
        status: LeadStatusUseCases,
        uow: SalesUnitOfWorkPort,
        notifier: SalesNotifierPort,
        calendar: SalesCalendarPort,
      ) => new FollowUpUseCases(repo, work, activity, status, uow, notifier, calendar),
    },
    {
      provide: ClientUseCases,
      inject: [
        SALES_CLIENT_REPOSITORY_PORT_TOKEN,
        SALES_WORK_REPOSITORY_PORT_TOKEN,
        SALES_LEAD_REPOSITORY_PORT_TOKEN,
        SALES_FOLLOW_UP_REPOSITORY_PORT_TOKEN,
        SALES_CALENDAR_PORT_TOKEN,
        SALES_NOTIFIER_PORT_TOKEN,
      ],
      useFactory: (
        repo: SalesClientRepositoryPort,
        work: SalesWorkRepositoryPort,
        leads: SalesLeadRepositoryPort,
        followUps: SalesFollowUpRepositoryPort,
        calendar: SalesCalendarPort,
        notifier: SalesNotifierPort,
      ) => new ClientUseCases(repo, work, leads, followUps, calendar, notifier),
    },
    {
      provide: FollowUpJobs,
      inject: [SALES_FOLLOW_UP_REPOSITORY_PORT_TOKEN, SALES_NOTIFIER_PORT_TOKEN, SALES_CALENDAR_PORT_TOKEN],
      useFactory: (repo: SalesFollowUpRepositoryPort, notifier: SalesNotifierPort, calendar: SalesCalendarPort) =>
        new FollowUpJobs(repo, notifier, calendar),
    },
    FollowUpJobRunner,
    {
      provide: SalesRightsUseCases,
      inject: [SALES_RIGHTS_REPOSITORY_PORT_TOKEN],
      useFactory: (repo: SalesRightsRepositoryPort) => new SalesRightsUseCases(repo),
    },
    {
      provide: ImportUseCases,
      inject: [
        SALES_IMPORT_REPOSITORY_PORT_TOKEN,
        SALES_IMPORT_TEMPLATE_PORT_TOKEN,
        DATA_TRANSFER_TOKENS.TRANSFER_JOB_REPOSITORY,
        STORAGE_TOKENS.FileStoragePort,
        FileInspectionService,
        ExcelJsSpreadsheetAdapter,
        CsvSpreadsheetAdapter,
        SALES_NOTIFIER_PORT_TOKEN,
        SALES_IMPORT_HISTORY_REPOSITORY_PORT_TOKEN,
      ],
      useFactory: (
        repo: SalesImportRepositoryPort,
        template: SalesImportTemplatePort,
        jobs: TransferJobRepository,
        storage: FileStoragePort,
        inspection: FileInspectionService,
        xlsx: ExcelJsSpreadsheetAdapter,
        csv: CsvSpreadsheetAdapter,
        notifier: SalesNotifierPort,
        history: SalesImportHistoryRepositoryPort,
      ) => new ImportUseCases(repo, template, jobs, storage, inspection, { xlsx, csv }, { xlsx, csv }, notifier, history),
    },
    { provide: SALES_IMPORT_HISTORY_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesImportHistoryRepository },
    {
      provide: ExportUseCases,
      inject: [
        SALES_EXPORT_REPOSITORY_PORT_TOKEN,
        SalesRightsUseCases,
        ListCompaniesForExport,
        ListLeadsUseCase,
        FollowUpUseCases,
        DATA_TRANSFER_TOKENS.TRANSFER_JOB_REPOSITORY,
        ExcelJsSpreadsheetAdapter,
        CsvSpreadsheetAdapter,
      ],
      useFactory: (
        repo: SalesExportRepositoryPort,
        rights: SalesRightsUseCases,
        companies: ListCompaniesForExport,
        leads: ListLeadsUseCase,
        followUps: FollowUpUseCases,
        jobs: TransferJobRepository,
        xlsx: ExcelJsSpreadsheetAdapter,
        csv: CsvSpreadsheetAdapter,
      ) => new ExportUseCases(repo, rights, companies, leads, followUps, jobs, { xlsx, csv }),
    },
    {
      provide: ContactUseCases,
      inject: [SALES_CONTACT_REPOSITORY_PORT_TOKEN],
      useFactory: (repo: SalesContactRepositoryPort) => new ContactUseCases(repo),
    },
    { provide: SALES_ADDRESS_REPOSITORY_PORT_TOKEN, useClass: PrismaSalesAddressRepository },
    {
      provide: AddressUseCases,
      inject: [SALES_ADDRESS_REPOSITORY_PORT_TOKEN],
      useFactory: (repo: SalesAddressRepositoryPort) => new AddressUseCases(repo),
    },
    {
      provide: ConvertCompanyToLeadUseCase,
      inject: [SALES_LEAD_REPOSITORY_PORT_TOKEN, SALES_NOTIFIER_PORT_TOKEN],
      useFactory: (repo: SalesLeadRepositoryPort, notifier: SalesNotifierPort) =>
        new ConvertCompanyToLeadUseCase(repo, notifier),
    },
    { provide: QUOTATION_TEMPLATE_REPOSITORY_PORT_TOKEN, useClass: PrismaQuotationTemplateRepository },
    {
      provide: QuotationTemplateUseCases,
      inject: [QUOTATION_TEMPLATE_REPOSITORY_PORT_TOKEN],
      useFactory: (repo: QuotationTemplateRepositoryPort) => new QuotationTemplateUseCases(repo),
    },
    { provide: QUOTATION_REPOSITORY_PORT_TOKEN, useClass: PrismaQuotationRepository },
    QuotationPdfTokenService,
    QuotationPdfService,
    QuotationDocxService,
    {
      provide: QuotationUseCases,
      inject: [
        QUOTATION_REPOSITORY_PORT_TOKEN,
        SALES_CLIENT_REPOSITORY_PORT_TOKEN,
        SALES_LEAD_REPOSITORY_PORT_TOKEN,
        GetProjectsUseCase,
        GetProjectDetailUseCase,
      ],
      useFactory: (
        repo: QuotationRepositoryPort,
        clients: SalesClientRepositoryPort,
        leads: SalesLeadRepositoryPort,
        getProjects: GetProjectsUseCase,
        getProjectDetail: GetProjectDetailUseCase,
      ) => new QuotationUseCases(repo, clients, leads, getProjects, getProjectDetail),
    },
  ],
})
export class SalesModule {}
