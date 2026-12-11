import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';

@ApiTags('categories')
@ApiBearerAuth()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  @ApiOperation({ summary: 'List categories for the current tenant' })
  list(@CurrentUser() user: AuthUser) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.categoriesService.list(user.tenantId);
  }

  @Post()
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Create a category for the current tenant' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCategoryDto) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.categoriesService.create(user.tenantId, dto);
  }

  @Patch(':id')
  @Roles(UserRole.TENANT_ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Update a category or its default assignee' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.categoriesService.update(user.tenantId, id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Delete a category' })
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.categoriesService.remove(user.tenantId, id);
  }
}
