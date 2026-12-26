import { Controller, Get, Param, ParseIntPipe, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../auth/presentation/guards/jwt-auth.guard';
import { PayrollService } from '../../application/services/payroll.service';

@ApiTags('My Salary Slips')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('payroll/my-slips')
export class MyPayrollController {
  constructor(private readonly payrollService: PayrollService) {}

  @Get()
  @ApiOperation({ summary: 'Employee self-service: list own released salary slips' })
  async listMySlips(@Req() req: { user: { emp_id: number } }) {
    return this.payrollService.listMyReleasedSlips(req.user.emp_id);
  }

  @Get(':year/:month')
  @ApiOperation({ summary: 'Employee self-service: view own released salary slip for a period' })
  async getMySlip(
    @Param('year', ParseIntPipe) year: number,
    @Param('month', ParseIntPipe) month: number,
    @Req() req: { user: { emp_id: number } },
  ) {
    return this.payrollService.getMyReleasedSlip(year, month, req.user.emp_id);
  }
}
