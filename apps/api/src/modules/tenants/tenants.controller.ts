import { Body, Controller, ForbiddenException, Get, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { CreateTenantDto, UpdateTenantDto } from './dto/tenant.dto';
import { TenantsService } from './tenants.service';

@ApiTags('tenants')
@ApiBearerAuth()
@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'List all tenants (Super Admin only)' })
  findAll() {
    return this.tenantsService.findAll();
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create a tenant (Super Admin only)' })
  create(@Body() dto: CreateTenantDto) {
    return this.tenantsService.create(dto);
  }

  @Get('me')
  @ApiOperation({ summary: 'Get current user tenant details' })
  getMyTenant(@CurrentUser() user: AuthUser) {
    if (!user.tenantId) {
      throw new ForbiddenException('No tenant associated with this account');
    }
    return this.tenantsService.findById(user.tenantId);
  }

  @Patch('me')
  @Roles(UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Update current tenant settings (Tenant Admin only)' })
  updateMyTenant(@CurrentUser() user: AuthUser, @Body() dto: UpdateTenantDto) {
    if (!user.tenantId) {
      throw new ForbiddenException('No tenant associated with this account');
    }
    return this.tenantsService.update(user.tenantId, dto);
  }
}
