import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import {
  AddTicketCommentDto,
  AssignTicketDto,
  ListTicketsQueryDto,
  UpdateTicketStatusDto,
} from './dto/ticket.dto';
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

  @Get('export/csv')
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.AUDITOR)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="tickets.csv"')
  @ApiProduces('text/csv')
  @ApiOperation({ summary: 'Export filtered tickets as CSV' })
  exportCsv(@CurrentUser() user: AuthUser, @Query() query: ListTicketsQueryDto) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.ticketsService.exportCsv(user.tenantId, query);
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

  @Patch(':id/assign')
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Assign or unassign a ticket within the tenant' })
  assign(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignTicketDto,
  ) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.ticketsService.assign(user.tenantId, id, user.userId, dto.assigneeId ?? null);
  }

  @Patch(':id/status')
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.AGENT)
  @ApiOperation({ summary: 'Update ticket status and record activity' })
  updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTicketStatusDto,
  ) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.ticketsService.updateStatus(user.tenantId, id, user.userId, dto.status);
  }

  @Post(':id/comments')
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.AGENT)
  @ApiOperation({ summary: 'Add a comment to a ticket activity trail' })
  addComment(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddTicketCommentDto,
  ) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.ticketsService.addComment(user.tenantId, id, user.userId, dto.comment);
  }
}
