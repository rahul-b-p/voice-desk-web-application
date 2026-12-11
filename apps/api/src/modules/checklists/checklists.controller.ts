import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { ChecklistsService } from './checklists.service';
import { CreateChecklistTemplateDto, UpdateChecklistTemplateDto } from './dto/checklist.dto';

@ApiTags('checklists')
@ApiBearerAuth()
@Controller('checklists')
export class ChecklistsController {
  constructor(private readonly checklistsService: ChecklistsService) {}

  @Get()
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.AUDITOR)
  @ApiOperation({ summary: 'List active checklist templates for the current tenant' })
  listActive(@CurrentUser() user: AuthUser) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.checklistsService.listActive(user.tenantId);
  }

  @Get('groups/:groupId/versions')
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.AUDITOR)
  @ApiOperation({ summary: 'List all versions of a checklist template group' })
  listVersions(
    @CurrentUser() user: AuthUser,
    @Param('groupId', ParseUUIDPipe) groupId: string,
  ) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.checklistsService.listVersions(user.tenantId, groupId);
  }

  @Get(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.AUDITOR)
  @ApiOperation({ summary: 'Get a specific checklist template version' })
  findOne(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.checklistsService.findById(user.tenantId, id);
  }

  @Post()
  @Roles(UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Create a new checklist template (v1)' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateChecklistTemplateDto) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.checklistsService.create(user.tenantId, dto);
  }

  @Put(':id')
  @Roles(UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Edit a checklist template by creating a new active version' })
  createNewVersion(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateChecklistTemplateDto,
  ) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.checklistsService.createNewVersion(user.tenantId, id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Deactivate a checklist template version' })
  deactivate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.checklistsService.deactivate(user.tenantId, id);
  }
}
