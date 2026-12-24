import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../../../auth/public-api';
import {
  CreateSavedFilterUseCase,
  DeleteSavedFilterUseCase,
  ExportIssuesUseCase,
  GetIssueFilterOptionsUseCase,
  ListSavedFiltersUseCase,
  SearchIssuesUseCase,
  StarSavedFilterUseCase,
  UpdateSavedFilterUseCase,
} from '../../application/use-cases/issue-search.use-cases';
import { ResolveIssueKeyUseCase } from '../../application/use-cases/resolve-issue-key.use-case';
import { ACCESS_POLICY_TOKEN, AccessPolicy } from '../../../auth/public-api';
import { Inject, Optional } from '@nestjs/common';
import {
  CreateSavedFilterDto,
  IssueSearchQueryDto,
  StarSavedFilterDto,
  UpdateSavedFilterDto,
} from '../dto/issue-search.dto';
import { issuesExportCsv, issuesExportXlsx } from '../issue-search-export';
import { mapTaskErrorToHttp } from '../tasks-error.mapper';

type AuthReq = Request & { user?: { emp_id: number } };

@ApiTags('Issues Search')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('issues')
export class IssuesSearchController {
  constructor(
    private readonly searchIssuesUseCase: SearchIssuesUseCase,
    private readonly exportIssuesUseCase: ExportIssuesUseCase,
    private readonly getFilterOptionsUseCase: GetIssueFilterOptionsUseCase,
    @Optional() private readonly resolveIssueKeyUseCase?: ResolveIssueKeyUseCase,
    @Optional() @Inject(ACCESS_POLICY_TOKEN) private readonly accessPolicy?: AccessPolicy,
  ) {}

  @Get('resolve/:key')
  async resolveKey(@Req() req: AuthReq, @Param('key') key: string) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = this.accessPolicy ? await this.accessPolicy.canManageTasks(empId) : false;
      return await this.resolveIssueKeyUseCase!.execute(key, empId, isAdmin);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get()
  async search(@Req() req: AuthReq, @Query() query: IssueSearchQueryDto) {
    try {
      return await this.searchIssuesUseCase.execute({
        rawQuery: query as unknown as Record<string, unknown>,
        actorEmpId: req.user!.emp_id,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get('filters/options')
  async getFilterOptions(@Req() req: AuthReq) {
    try {
      return await this.getFilterOptionsUseCase.execute(req.user!.emp_id);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get('export')
  async exportIssues(
    @Req() req: AuthReq,
    @Query() query: IssueSearchQueryDto,
    @Res() res: Response,
  ) {
    try {
      const format = query.format === 'csv' ? 'csv' : 'xlsx';
      const items = await this.exportIssuesUseCase.execute({
        rawCriteria: query as unknown as Record<string, unknown>,
        actorEmpId: req.user!.emp_id,
      });
      const dateStr = new Date().toISOString().slice(0, 10);
      if (format === 'csv') {
        const buf = issuesExportCsv(items);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="issues-${dateStr}.csv"`,
        );
        res.send(buf);
        return;
      }
      const buf = await issuesExportXlsx(items);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="issues-${dateStr}.xlsx"`,
      );
      res.send(buf);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }
}

@ApiTags('Saved Filters')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('saved-filters')
export class SavedFiltersController {
  constructor(
    private readonly listSavedFiltersUseCase: ListSavedFiltersUseCase,
    private readonly createSavedFilterUseCase: CreateSavedFilterUseCase,
    private readonly updateSavedFilterUseCase: UpdateSavedFilterUseCase,
    private readonly deleteSavedFilterUseCase: DeleteSavedFilterUseCase,
    private readonly starSavedFilterUseCase: StarSavedFilterUseCase,
  ) {}

  @Get()
  async list(@Req() req: AuthReq) {
    try {
      return await this.listSavedFiltersUseCase.execute(req.user!.emp_id);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post()
  async create(@Req() req: AuthReq, @Body() dto: CreateSavedFilterDto) {
    try {
      return await this.createSavedFilterUseCase.execute({
        name: dto.name,
        share_scope: dto.share_scope,
        project_id: dto.project_id,
        criteria: dto.criteria,
        actorEmpId: req.user!.emp_id,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Patch(':id')
  async update(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateSavedFilterDto,
  ) {
    try {
      return await this.updateSavedFilterUseCase.execute({
        filterId: id,
        name: dto.name,
        share_scope: dto.share_scope,
        project_id: dto.project_id,
        criteria: dto.criteria,
        actorEmpId: req.user!.emp_id,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Delete(':id')
  async remove(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) id: number,
  ) {
    try {
      return await this.deleteSavedFilterUseCase.execute({
        filterId: id,
        actorEmpId: req.user!.emp_id,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post(':id/star')
  async star(
    @Req() req: AuthReq,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: StarSavedFilterDto,
  ) {
    try {
      return await this.starSavedFilterUseCase.execute({
        filterId: id,
        starred: dto.starred,
        actorEmpId: req.user!.emp_id,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }
}
