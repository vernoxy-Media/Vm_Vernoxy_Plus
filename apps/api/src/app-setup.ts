import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import * as express from 'express';
import * as path from 'path';
import * as fs from 'fs';
const cookieParser = require('cookie-parser');
import { GlobalExceptionFilter } from './core/filters/global-exception.filter';
import { createValidationException } from './core/filters/validation-exception.factory';
import { FileAccessService } from './modules/auth/public-api';
import { EnvConfig } from './core/config/env.config';
import { gzipResponses } from './core/http/gzip.middleware';

/** The only routes that take a body of up to 10 MB; everywhere else a large body is refused. */
export const LARGE_BODY_ROUTES = [
  /^\/api\/v1\/sales\/(clients|leads)\/[^/]+\/quotations/,
  /^\/api\/v1\/sales\/(quotations|quotation-templates|imports|exports)/,
  /^\/api\/v1\/admin\/templates/,
  /^\/api\/v1\/employees\/[^/]+\/documents/,
  /^\/api\/v1\/payroll\/[^/]+\/[^/]+\/slips/,
];

const EMAIL_BODY_ROUTES = [/^\/api\/v1\/sales\/email-templates/, /^\/api\/v1\/sales\/campaigns\/\d+\/companies\/\d+\/emails/];

/**
 * Meta signs the bytes it sends, so the webhook needs the body exactly as it came. One call can carry many updates (up to 3 MB).
 */
export const whatsappWebhookBody = express.json({ limit: '3mb', verify: (req, _res, raw) => { (req as express.Request & { rawBody?: Buffer }).rawBody = raw; } });

export function configureApp(app: INestApplication, env?: EnvConfig): void {
  (app.getHttpAdapter().getInstance() as express.Application).set('trust proxy', true);

  // Security middlewares
  app.use(
    helmet({
      contentSecurityPolicy: false,
    }),
  );
  // Replies are sent gzipped when the browser accepts it (lists of tasks, projects, chats are mostly repeating JSON)
  app.use(gzipResponses());
  app.use(cookieParser());
  // A long chat message in Hindi or Gujarati takes 3 bytes a letter, so chat gets more room than the other routes.
  app.use('/api/v1/messenger', express.json({ limit: '256kb' }));
  // Quotation photos and document templates travel inside the JSON, and imports and exports can list many rows.
  app.use(LARGE_BODY_ROUTES, express.json({ limit: '10mb' }));
  app.use('/api/v1/whatsapp/webhook', whatsappWebhookBody);
  // The text of an email
  app.use(EMAIL_BODY_ROUTES, express.json({ limit: '512kb' }));
  app.use(express.json({ limit: '10kb' }));
  app.use(express.urlencoded({ extended: true, limit: '10kb' }));

  // CORS restricted to configured WEB_ORIGIN with credentials
  const webOrigin = env?.WEB_ORIGIN || process.env.WEB_ORIGIN;
  app.enableCors({
    origin: webOrigin ? webOrigin : true,
    credentials: true,
  });

  // Static file serving for storage attachments
  const storageCandidate1 = path.resolve(process.cwd(), 'storage');
  const storageCandidate2 = path.resolve(__dirname, '../../..', 'storage');
  const storagePath = fs.existsSync(storageCandidate1) ? storageCandidate1 : storageCandidate2;
  if (fs.existsSync(storagePath)) {
    // Only for a signed-in employee on an allowed network; profile photos have their own signed links
    const files = app.get(FileAccessService, { strict: false }).protect(express.static(storagePath));
    app.use('/files', files);
    app.use('/api/v1/files', files);
  }

  // Global REST API prefix /api/v1, excluding .well-known and files
  app.setGlobalPrefix('api/v1', {
    exclude: ['\\.well-known/(.*)', 'files/(.*)', 'api/v1/files/(.*)'],
  });

  // Global Validation Pipe with whitelist & forbidNonWhitelisted
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: createValidationException,
    }),
  );

  // Global RFC 7807 problem+json Exception Filter
  app.useGlobalFilters(new GlobalExceptionFilter());

  // OpenAPI 3.1 Swagger configuration
  const config = new DocumentBuilder()
    .setTitle('Vernoxy Pulse API')
    .setDescription('Sales CRM + HRMS REST API contracts')
    .setVersion('1.0.0')
    .addBearerAuth()
    .addTag('Auth', 'Authentication, 2FA OTP, and session management')
    .addTag('Health', 'System and database health check')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
    },
  });
}
