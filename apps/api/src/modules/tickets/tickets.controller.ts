import { Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { ListTicketsQueryDto } from './dto/ticket.dto';
import { TicketsService } from './tickets.service';

@ApiTags('tickets')
@ApiBearerAuth()
@Controller('tickets')
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  @Get()
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.AGENT, UserRole.AUDITOR)
  @ApiOperation({ summary: 'List tickets with filtering, search, sorting, and pagination' })
  list(@CurrentUser() user: AuthUser, @Query() query: ListTicketsQueryDto) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.ticketsService.list(user.tenantId, query);
  }

  @Get(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.AGENT, UserRole.AUDITOR)
  @ApiOperation({ summary: 'Get ticket details' })
  findOne(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.ticketsService.findById(user.tenantId, id);
  }

  @Get(':id/activity')
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.AGENT, UserRole.AUDITOR)
  @ApiOperation({ summary: 'Get chronological audit trail for a ticket' })
  getActivity(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.ticketsService.getActivity(user.tenantId, id);
  }
}
