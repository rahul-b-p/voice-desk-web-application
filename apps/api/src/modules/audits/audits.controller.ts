import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { AuditsService } from './audits.service';
import { ListAuditsQueryDto, SubmitAuditDto } from './dto/audit.dto';

@ApiTags('audits')
@ApiBearerAuth()
@Controller('audits')
export class AuditsController {
  constructor(private readonly auditsService: AuditsService) {}

  @Post()
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.AUDITOR)
  @ApiOperation({ summary: 'Submit an audit against a checklist template version' })
  submit(@CurrentUser() user: AuthUser, @Body() dto: SubmitAuditDto) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.auditsService.submit(user.tenantId, user.userId, dto);
  }

  @Get()
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.AUDITOR)
  @ApiOperation({ summary: 'List audits for the current tenant' })
  list(@CurrentUser() user: AuthUser, @Query() query: ListAuditsQueryDto) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.auditsService.list(user.tenantId, query);
  }

  @Get('export/csv')
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.AUDITOR)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="audits.csv"')
  @ApiProduces('text/csv')
  @ApiOperation({ summary: 'Export audit results as CSV' })
  exportCsv(@CurrentUser() user: AuthUser, @Query() query: ListAuditsQueryDto) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.auditsService.exportCsv(user.tenantId, query);
  }

  @Get(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.AUDITOR)
  @ApiOperation({ summary: 'Get audit details and answers' })
  findOne(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.auditsService.findById(user.tenantId, id);
  }
}
