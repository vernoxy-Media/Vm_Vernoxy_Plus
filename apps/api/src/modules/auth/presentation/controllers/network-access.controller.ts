import {
  Body,
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
  Param,
  ParseIntPipe,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { NetworkAccessService } from '../../application/services/network-access.service';
import type { NetworkAccessSettings } from '../../application/ports/network-access.port';
import { isInNetworks, suggestedNetwork } from '../../domain/services/network-access.rules';
import { GrantRemoteAccessDto, NetworkAccessEventsQueryDto, UpdateNetworkAccessDto } from '../dto/network-access.dto';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { resolveClientNetwork } from '../http/client-network';
import { mapAuthErrorToHttp } from './auth.controller';

@Injectable()
export class AdminOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (context.switchToHttp().getRequest<Request>().user?.is_admin) return true;
    throw new ForbiddenException('Only an Admin can manage network access.');
  }
}

@ApiTags('Network access')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, AdminOnlyGuard)
@Controller('admin/network-access')
export class NetworkAccessController {
  constructor(@Inject(NetworkAccessService) private readonly service: NetworkAccessService) {}

  @Get('settings')
  @ApiOperation({ summary: 'Office network settings, with the address the server sees for you' })
  async getSettings(@Req() req: Request) {
    return this.withVisitor(await this.service.getSettings(), req);
  }

  @Put('settings')
  @ApiOperation({ summary: 'Change the office addresses and whether others are blocked' })
  async updateSettings(@Req() req: Request, @Body() dto: UpdateNetworkAccessDto) {
    const { ip, verified } = resolveClientNetwork(req);
    const saved = await this.service.updateSettings(dto, { empId: req.user!.emp_id, ip, ipVerified: verified }).catch(mapAuthErrorToHttp);
    return this.withVisitor(saved, req);
  }

  @Get('remote-employees')
  @ApiOperation({ summary: 'Employees who can use the app from anywhere now' })
  async listRemote() {
    return { items: await this.service.listRemoteEmployees() };
  }

  @Get('employees/:id')
  @ApiOperation({ summary: 'Work from home access of one employee' })
  getRemote(@Param('id', ParseIntPipe) id: number) {
    return this.service.getRemoteAccess(id).catch(mapAuthErrorToHttp);
  }

  @Put('employees/:id')
  @ApiOperation({ summary: 'Let an employee use the app from anywhere until a date' })
  grantRemote(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() dto: GrantRemoteAccessDto) {
    return this.service.grantRemoteAccess(id, new Date(dto.until), dto.reason ?? '', this.actor(req)).catch(mapAuthErrorToHttp);
  }

  @Delete('employees/:id')
  @ApiOperation({ summary: 'End work from home access now' })
  revokeRemote(@Req() req: Request, @Param('id', ParseIntPipe) id: number) {
    return this.service.revokeRemoteAccess(id, this.actor(req)).catch(mapAuthErrorToHttp);
  }

  @Get('events')
  @ApiOperation({ summary: 'Blocked attempts and changes, newest first' })
  async listEvents(@Query() query: NetworkAccessEventsQueryDto) {
    const limit = query.limit ?? 20;
    const rows = await this.service.listEvents({ empId: query.emp_id, beforeId: query.before, limit: limit + 1 });
    return { items: rows.slice(0, limit), has_more: rows.length > limit };
  }

  private actor(req: Request) {
    return { empId: req.user!.emp_id, ip: resolveClientNetwork(req).ip };
  }

  private async withVisitor(settings: NetworkAccessSettings, req: Request) {
    const { ip, verified } = resolveClientNetwork(req);
    return {
      ...settings,
      your_ip: ip,
      your_network: ip ? suggestedNetwork(ip) : null,
      your_ip_allowed: isInNetworks(ip, settings.allowed_networks),
      ip_verified: verified,
      suspected_offices: await this.service.listSuspectedOffices(settings),
    };
  }
}
