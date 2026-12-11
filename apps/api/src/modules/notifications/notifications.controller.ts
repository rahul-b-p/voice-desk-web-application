import { Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { ListNotificationsQueryDto } from './dto/notification.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List notifications and unread count for the authenticated user' })
  list(@CurrentUser() user: AuthUser, @Query() query: ListNotificationsQueryDto) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.notificationsService.listForUser(user.tenantId, user.userId, query);
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Mark all unread notifications as read' })
  markAllRead(@CurrentUser() user: AuthUser) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.notificationsService.markAllRead(user.tenantId, user.userId);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark a single notification as read' })
  markRead(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    if (!user.tenantId) throw new ForbiddenException('Tenant context required');
    return this.notificationsService.markRead(user.tenantId, user.userId, id);
  }
}
