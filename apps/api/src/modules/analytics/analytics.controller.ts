import { Controller, ForbiddenException, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { AnalyticsService } from './analytics.service';
import { AnalyticsFilterDto } from './dto/analytics.dto';

@ApiTags('analytics')
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('summary')
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.AUDITOR)
  @ApiOperation({ summary: 'Get KPI summary, severity distribution, and top recurring keywords' })
  getSummary(@CurrentUser() user: AuthUser, @Query() filter: AnalyticsFilterDto) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.analyticsService.getSummary(user.tenantId, filter);
  }

  @Get('trends')
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.AUDITOR)
  @ApiOperation({ summary: 'Get daily sentiment trend over time' })
  getTrends(@CurrentUser() user: AuthUser, @Query() filter: AnalyticsFilterDto) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.analyticsService.getTrends(user.tenantId, filter);
  }

  @Get('categories')
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.AUDITOR)
  @ApiOperation({ summary: 'Get feedback/complaint volume by category' })
  getCategories(@CurrentUser() user: AuthUser, @Query() filter: AnalyticsFilterDto) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.analyticsService.getCategoryBreakdown(user.tenantId, filter);
  }
}
