import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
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
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../../auth/public-api';
import {
  TaskNotFoundError,
  TaskPermissionDeniedError,
} from '../../../tasks/public-api';
import { ExecuteAutomationUseCase } from '../../application/use-cases/execute-automation.use-case';
import {
  CreateAutomationRuleUseCase,
  DeleteAutomationRuleUseCase,
  DuplicateAutomationRuleUseCase,
  GetAutomationRuleUseCase,
  ListAutomationAuditLogsUseCase,
  ListAutomationRulesUseCase,
  ListManualAutomationsForIssueUseCase,
  ToggleAutomationRuleUseCase,
  UpdateAutomationRuleUseCase,
} from '../../application/use-cases/manage-automation-rules.use-cases';
import { AutomationExecutionStatus } from '../../domain/entities/automation-rule.entity';
import {
  AutomationPermissionDeniedError,
  AutomationRuleNotFoundError,
  AutomationValidationError,
} from '../../domain/errors/automation.errors';
import {
  CreateAutomationRuleDto,
  ToggleAutomationRuleDto,
  UpdateAutomationRuleDto,
} from '../dto/automation.dto';

type AuthReq = Request & { user?: { emp_id: number } };

function mapError(err: unknown): never {
  if (err instanceof AutomationRuleNotFoundError || err instanceof TaskNotFoundError) {
    throw new NotFoundException(err.message);
  }
  if (err instanceof AutomationPermissionDeniedError || err instanceof TaskPermissionDeniedError) {
    throw new ForbiddenException(err.message);
  }
  if (err instanceof AutomationValidationError) {
    throw new BadRequestException(err.message);
  }
  throw err;
}

@ApiTags('Project Automation')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class AutomationController {
  constructor(
    private readonly listRules: ListAutomationRulesUseCase,
    private readonly getRule: GetAutomationRuleUseCase,
    private readonly createRule: CreateAutomationRuleUseCase,
    private readonly updateRule: UpdateAutomationRuleUseCase,
    private readonly deleteRule: DeleteAutomationRuleUseCase,
    private readonly toggleRule: ToggleAutomationRuleUseCase,
    private readonly duplicateRule: DuplicateAutomationRuleUseCase,
    private readonly listLogs: ListAutomationAuditLogsUseCase,
    private readonly listManualForIssue: ListManualAutomationsForIssueUseCase,
    private readonly executor: ExecuteAutomationUseCase,
  ) {}

  @Get('projects/:projectId/automations')
  async listProjectRules(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: AuthReq,
  ) {
    try {
      return await this.listRules.execute(projectId, req.user!.emp_id);
    } catch (err) {
      mapError(err);
    }
  }

  @Post('projects/:projectId/automations')
  async createProjectRule(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateAutomationRuleDto,
    @Req() req: AuthReq,
  ) {
    try {
      return await this.createRule.execute({
        projectId,
        actorEmpId: req.user!.emp_id,
        name: dto.name,
        description: dto.description,
        is_enabled: dto.is_enabled,
        owner_emp_id: dto.owner_emp_id,
        definition: dto.definition,
        allow_other_rules: dto.allow_other_rules,
        notify_owner_on_error: dto.notify_owner_on_error,
      });
    } catch (err) {
      mapError(err);
    }
  }

  // Registered before :ruleId routes so "logs" is never parsed as an integer ruleId
  @Get('projects/:projectId/automations/logs')
  async listProjectAuditLogs(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: AuthReq,
    @Query('page') page = '1',
    @Query('limit') limit = '25',
    @Query('status') status?: AutomationExecutionStatus,
  ) {
    try {
      return await this.listLogs.execute({
        projectId,
        status: status || undefined,
        page: Number(page) || 1,
        limit: Number(limit) || 25,
        actorEmpId: req.user!.emp_id,
      });
    } catch (err) {
      mapError(err);
    }
  }

  @Get('projects/:projectId/automations/:ruleId')
  async getProjectRule(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('ruleId', ParseIntPipe) ruleId: number,
    @Req() req: AuthReq,
  ) {
    try {
      return await this.getRule.execute(projectId, ruleId, req.user!.emp_id);
    } catch (err) {
      mapError(err);
    }
  }

  @Patch('projects/:projectId/automations/:ruleId')
  async updateProjectRule(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('ruleId', ParseIntPipe) ruleId: number,
    @Body() dto: UpdateAutomationRuleDto,
    @Req() req: AuthReq,
  ) {
    try {
      return await this.updateRule.execute({
        projectId,
        ruleId,
        actorEmpId: req.user!.emp_id,
        name: dto.name,
        description: dto.description,
        is_enabled: dto.is_enabled,
        owner_emp_id: dto.owner_emp_id,
        definition: dto.definition,
        allow_other_rules: dto.allow_other_rules,
        notify_owner_on_error: dto.notify_owner_on_error,
      });
    } catch (err) {
      mapError(err);
    }
  }

  @Delete('projects/:projectId/automations/:ruleId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteProjectRule(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('ruleId', ParseIntPipe) ruleId: number,
    @Req() req: AuthReq,
  ) {
    try {
      await this.deleteRule.execute(projectId, ruleId, req.user!.emp_id);
    } catch (err) {
      mapError(err);
    }
  }

  @Patch('projects/:projectId/automations/:ruleId/toggle')
  async toggleProjectRule(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('ruleId', ParseIntPipe) ruleId: number,
    @Body() dto: ToggleAutomationRuleDto,
    @Req() req: AuthReq,
  ) {
    try {
      return await this.toggleRule.execute(projectId, ruleId, dto.is_enabled, req.user!.emp_id);
    } catch (err) {
      mapError(err);
    }
  }

  @Post('projects/:projectId/automations/:ruleId/duplicate')
  async duplicateProjectRule(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('ruleId', ParseIntPipe) ruleId: number,
    @Req() req: AuthReq,
  ) {
    try {
      return await this.duplicateRule.execute(projectId, ruleId, req.user!.emp_id);
    } catch (err) {
      mapError(err);
    }
  }

  @Post('projects/:projectId/automations/:ruleId/run-now')
  async runScheduledRuleNow(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('ruleId', ParseIntPipe) ruleId: number,
    @Req() req: AuthReq,
  ) {
    try {
      return await this.executor.runScheduledRuleNow(projectId, ruleId, req.user!.emp_id);
    } catch (err) {
      mapError(err);
    }
  }

  @Get('projects/:projectId/automations/:ruleId/logs')
  async listRuleAuditLogs(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('ruleId', ParseIntPipe) ruleId: number,
    @Req() req: AuthReq,
    @Query('page') page = '1',
    @Query('limit') limit = '25',
    @Query('status') status?: AutomationExecutionStatus,
  ) {
    try {
      return await this.listLogs.execute({
        projectId,
        ruleId,
        status: status || undefined,
        page: Number(page) || 1,
        limit: Number(limit) || 25,
        actorEmpId: req.user!.emp_id,
      });
    } catch (err) {
      mapError(err);
    }
  }

  @Get('tasks/:taskId/automations/manual')
  async listManualForTask(
    @Param('taskId', ParseIntPipe) taskId: number,
    @Req() req: AuthReq,
  ) {
    try {
      return await this.listManualForIssue.execute(taskId, req.user!.emp_id);
    } catch (err) {
      mapError(err);
    }
  }

  @Post('tasks/:taskId/automations/:ruleId/run')
  async runManualOnTask(
    @Param('taskId', ParseIntPipe) taskId: number,
    @Param('ruleId', ParseIntPipe) ruleId: number,
    @Req() req: AuthReq,
  ) {
    try {
      return await this.executor.runManualRuleOnIssue(taskId, ruleId, req.user!.emp_id);
    } catch (err) {
      mapError(err);
    }
  }
}
