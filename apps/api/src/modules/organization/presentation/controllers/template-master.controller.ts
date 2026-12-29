import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../auth/public-api';
import { OrganizationAdminGuard } from '../guards/organization-admin.guard';
import { TemplateMasterUseCases } from '../../application/use-cases/template-master.use-cases';
import { TemplateNotFoundError, TemplateValidationError } from '../../domain/entities/template-master';
import {
  CreateTemplateMasterDto,
  ListTemplateMasterQueryDto,
  UpdateTemplateMasterDto,
} from '../dto/template-master.dto';

interface AuthenticatedRequest {
  user: {
    emp_id: number;
  };
}

async function run<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof TemplateNotFoundError) {
      throw new NotFoundException(err.message);
    }
    if (err instanceof TemplateValidationError) {
      throw new BadRequestException(err.message);
    }
    throw err;
  }
}

@ApiTags('Admin - Template Master')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, OrganizationAdminGuard)
@Controller('admin/templates')
export class TemplateMasterController {
  constructor(private readonly templateMaster: TemplateMasterUseCases) { }

  @Get('categories')
  @ApiOperation({ summary: 'List predefined template categories and supported placeholders' })
  getCategories() {
    return this.templateMaster.getCategories();
  }

  @Get()
  @ApiOperation({ summary: 'List all templates with search, category, status, and pagination' })
  list(@Query() query: ListTemplateMasterQueryDto) {
    return run(() => this.templateMaster.list(query));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single template by ID' })
  getById(@Param('id', ParseIntPipe) id: number) {
    return run(() => this.templateMaster.getById(id));
  }

  @Post()
  @ApiOperation({ summary: 'Create a new template under a predefined category' })
  create(@Body() dto: CreateTemplateMasterDto, @Req() req: AuthenticatedRequest) {
    return run(() => this.templateMaster.create(dto, req.user.emp_id));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an existing template' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTemplateMasterDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return run(() => this.templateMaster.update(id, dto, req.user.emp_id));
  }

  @Patch(':id/activate')
  @ApiOperation({ summary: 'Activate a template' })
  activate(@Param('id', ParseIntPipe) id: number, @Req() req: AuthenticatedRequest) {
    return run(() => this.templateMaster.activate(id, req.user.emp_id));
  }

  @Patch(':id/deactivate')
  @ApiOperation({ summary: 'Deactivate a template' })
  deactivate(@Param('id', ParseIntPipe) id: number, @Req() req: AuthenticatedRequest) {
    return run(() => this.templateMaster.deactivate(id, req.user.emp_id));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft delete a template' })
  remove(@Param('id', ParseIntPipe) id: number, @Req() req: AuthenticatedRequest) {
    return run(() => this.templateMaster.softDelete(id, req.user.emp_id));
  }
}
