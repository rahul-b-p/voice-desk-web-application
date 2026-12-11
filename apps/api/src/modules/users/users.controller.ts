import { Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AcceptInviteDto, InviteUserDto, UpdateUserRoleDto, UpdateUserStatusDto } from './dto/user.dto';
import { UserRole } from './entities/user.entity';
import { UsersService } from './users.service';

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiBearerAuth()
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'List users in the current tenant' })
  listUsers(@CurrentUser() user: AuthUser) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.usersService.listByTenant(user.tenantId);
  }

  @Post('invite')
  @ApiBearerAuth()
  @Roles(UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Invite a user to the current tenant by email and role' })
  invite(@CurrentUser() user: AuthUser, @Body() dto: InviteUserDto) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.usersService.inviteUser(user.tenantId, dto);
  }

  @Public()
  @Post('accept-invite')
  @ApiOperation({ summary: 'Accept a tenant invite and set account password' })
  acceptInvite(@Body() dto: AcceptInviteDto) {
    return this.usersService.acceptInvite(dto);
  }

  @Patch(':id/role')
  @ApiBearerAuth()
  @Roles(UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Update a user role within the current tenant' })
  updateRole(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserRoleDto,
  ) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.usersService.updateRole(user.tenantId, id, dto.role);
  }

  @Patch(':id/status')
  @ApiBearerAuth()
  @Roles(UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Enable or disable a user within the current tenant' })
  updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserStatusDto,
  ) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.usersService.updateStatus(user.tenantId, id, dto.status);
  }
}
