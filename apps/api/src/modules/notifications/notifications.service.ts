import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { ListNotificationsQueryDto } from './dto/notification.dto';
import { Notification, NotificationEventType } from './entities/notification.entity';

export interface NotificationBroadcaster {
  emitToTenant(tenantId: string, event: string, payload: unknown): void;
  emitToUser(userId: string, event: string, payload: unknown): void;
}

@Injectable()
export class NotificationsService {
  private broadcaster?: NotificationBroadcaster;

  constructor(
    @InjectRepository(Notification) private readonly notificationsRepo: Repository<Notification>,
  ) {}

  registerBroadcaster(broadcaster: NotificationBroadcaster): void {
    this.broadcaster = broadcaster;
  }

  async notify(params: {
    tenantId: string;
    userId?: string | null;
    type: NotificationEventType;
    payload: Record<string, unknown>;
  }): Promise<Notification> {
    const notification = this.notificationsRepo.create({
      tenantId: params.tenantId,
      userId: params.userId ?? null,
      type: params.type,
      payload: params.payload,
      readAt: null,
    });
    const saved = await this.notificationsRepo.save(notification);

    if (this.broadcaster) {
      if (params.userId) {
        this.broadcaster.emitToUser(params.userId, params.type, saved);
      } else {
        this.broadcaster.emitToTenant(params.tenantId, params.type, saved);
      }
    }

    return saved;
  }

  async listForUser(tenantId: string, userId: string, query: ListNotificationsQueryDto) {
    const qb = this.notificationsRepo
      .createQueryBuilder('n')
      .where('n.tenant_id = :tenantId', { tenantId })
      .andWhere('(n.user_id = :userId OR n.user_id IS NULL)', { userId });

    if (query.unreadOnly) {
      qb.andWhere('n.read_at IS NULL');
    }

    const [items, total] = await qb
      .orderBy('n.created_at', 'DESC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();

    const unreadCount = await this.notificationsRepo
      .createQueryBuilder('n')
      .where('n.tenant_id = :tenantId', { tenantId })
      .andWhere('(n.user_id = :userId OR n.user_id IS NULL)', { userId })
      .andWhere('n.read_at IS NULL')
      .getCount();

    return {
      items,
      unreadCount,
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async markRead(tenantId: string, userId: string, notificationId: string): Promise<Notification> {
    const notification = await this.notificationsRepo.findOne({
      where: [
        { id: notificationId, tenantId, userId },
        { id: notificationId, tenantId, userId: IsNull() },
      ],
    });
    if (!notification) {
      throw new NotFoundException('Notification not found');
    }

    if (!notification.readAt) {
      notification.readAt = new Date();
      return this.notificationsRepo.save(notification);
    }
    return notification;
  }

  async markAllRead(tenantId: string, userId: string): Promise<{ updated: number }> {
    const result = await this.notificationsRepo
      .createQueryBuilder()
      .update(Notification)
      .set({ readAt: new Date() })
      .where('tenant_id = :tenantId', { tenantId })
      .andWhere('(user_id = :userId OR user_id IS NULL)', { userId })
      .andWhere('read_at IS NULL')
      .execute();

    return { updated: result.affected ?? 0 };
  }
}
