import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { NotificationEventType } from '../notifications/entities/notification.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { User } from '../users/entities/user.entity';
import { ListTicketsQueryDto } from './dto/ticket.dto';
import { TicketActivity, TicketActivityAction } from './entities/ticket-activity.entity';
import { Ticket, TicketStatus } from './entities/ticket.entity';

const SORT_COLUMN_MAP: Record<ListTicketsQueryDto['sortBy'], string> = {
  createdAt: 'ticket.created_at',
  dueAt: 'ticket.due_at',
  severity: 'ticket.severity',
  status: 'ticket.status',
};

@Injectable()
export class TicketsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Ticket) private readonly ticketsRepo: Repository<Ticket>,
    @InjectRepository(TicketActivity) private readonly activityRepo: Repository<TicketActivity>,
    @InjectRepository(User) private readonly usersRepo: Repository<User>,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  async list(tenantId: string, query: ListTicketsQueryDto) {
    const qb = this.buildFilteredQuery(tenantId, query);
    const sortColumn = SORT_COLUMN_MAP[query.sortBy] ?? 'ticket.created_at';

    const [items, total] = await qb
      .orderBy(sortColumn, query.sortOrder)
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();

    return {
      items: items.map((item) => ({
        ...item,
        assignee: item.assignee
          ? { id: item.assignee.id, fullName: item.assignee.fullName, email: item.assignee.email }
          : null,
      })),
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async exportCsv(tenantId: string, query: ListTicketsQueryDto): Promise<string> {
    const qb = this.buildFilteredQuery(tenantId, query);
    const sortColumn = SORT_COLUMN_MAP[query.sortBy] ?? 'ticket.created_at';
    const items = await qb.orderBy(sortColumn, query.sortOrder).take(5000).getMany();

    const headers = [
      'id',
      'title',
      'severity',
      'status',
      'sourceType',
      'category',
      'assigneeEmail',
      'dueAt',
      'resolvedAt',
      'createdAt',
    ];

    const rows = items.map((t) =>
      [
        t.id,
        t.title,
        t.severity,
        t.status,
        t.sourceType,
        t.category?.name ?? '',
        t.assignee?.email ?? '',
        t.dueAt ? t.dueAt.toISOString() : '',
        t.resolvedAt ? t.resolvedAt.toISOString() : '',
        t.createdAt.toISOString(),
      ]
        .map((cell) => this.escapeCsvCell(String(cell)))
        .join(','),
    );

    return [headers.join(','), ...rows].join('\n');
  }

  async findById(tenantId: string, ticketId: string): Promise<Ticket> {
    const ticket = await this.ticketsRepo.findOne({
      where: { id: ticketId, tenantId },
      relations: ['category', 'assignee'],
    });
    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }
    return ticket;
  }

  async getActivity(tenantId: string, ticketId: string): Promise<TicketActivity[]> {
    const ticket = await this.ticketsRepo.findOne({ where: { id: ticketId, tenantId } });
    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    return this.activityRepo.find({
      where: { ticketId: ticket.id },
      order: { createdAt: 'ASC' },
    });
  }

  async assign(
    tenantId: string,
    ticketId: string,
    actorId: string,
    assigneeId: string | null,
  ): Promise<Ticket> {
    if (assigneeId) {
      const assignee = await this.usersRepo.findOne({ where: { id: assigneeId, tenantId } });
      if (!assignee) {
        throw new BadRequestException('Assignee does not belong to this tenant');
      }
    }

    const saved = await this.dataSource.transaction(async (manager) => {
      const ticket = await manager.findOne(Ticket, { where: { id: ticketId, tenantId } });
      if (!ticket) {
        throw new NotFoundException('Ticket not found');
      }

      const previousAssigneeId = ticket.assigneeId;
      ticket.assigneeId = assigneeId;
      const updated = await manager.save(ticket);

      const activity = manager.create(TicketActivity, {
        ticketId: updated.id,
        actorId,
        action: TicketActivityAction.ASSIGNED,
        meta: { previousAssigneeId, assigneeId },
      });
      await manager.save(activity);

      return updated;
    });

    await this.notificationsService?.notify({
      tenantId,
      userId: assigneeId,
      type: NotificationEventType.TICKET_ASSIGNED,
      payload: {
        ticketId: saved.id,
        title: saved.title,
        assigneeId,
      },
    });

    return saved;
  }

  async updateStatus(
    tenantId: string,
    ticketId: string,
    actorId: string,
    nextStatus: TicketStatus,
  ): Promise<Ticket> {
    const { saved, previousStatus, changed } = await this.dataSource.transaction(async (manager) => {
      const ticket = await manager.findOne(Ticket, { where: { id: ticketId, tenantId } });
      if (!ticket) {
        throw new NotFoundException('Ticket not found');
      }

      const prev = ticket.status;
      if (prev === nextStatus) {
        return { saved: ticket, previousStatus: prev, changed: false };
      }

      ticket.status = nextStatus;
      if (nextStatus === TicketStatus.RESOLVED || nextStatus === TicketStatus.CLOSED) {
        ticket.resolvedAt = ticket.resolvedAt ?? new Date();
      } else {
        ticket.resolvedAt = null;
      }

      const updated = await manager.save(ticket);

      const activity = manager.create(TicketActivity, {
        ticketId: updated.id,
        actorId,
        action: TicketActivityAction.STATUS_CHANGED,
        meta: { previousStatus: prev, nextStatus },
      });
      await manager.save(activity);

      return { saved: updated, previousStatus: prev, changed: true };
    });

    if (changed) {
      await this.notificationsService?.notify({
        tenantId,
        type: NotificationEventType.TICKET_STATUS_CHANGED,
        payload: {
          ticketId: saved.id,
          title: saved.title,
          previousStatus,
          nextStatus,
        },
      });
    }

    return saved;
  }

  async addComment(
    tenantId: string,
    ticketId: string,
    actorId: string,
    comment: string,
  ): Promise<TicketActivity> {
    const ticket = await this.ticketsRepo.findOne({ where: { id: ticketId, tenantId } });
    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    const activity = this.activityRepo.create({
      ticketId: ticket.id,
      actorId,
      action: TicketActivityAction.COMMENTED,
      meta: { comment: comment.trim() },
    });
    return this.activityRepo.save(activity);
  }

  private buildFilteredQuery(tenantId: string, query: ListTicketsQueryDto) {
    const qb = this.ticketsRepo
      .createQueryBuilder('ticket')
      .leftJoinAndSelect('ticket.category', 'category')
      .leftJoinAndSelect('ticket.assignee', 'assignee')
      .where('ticket.tenant_id = :tenantId', { tenantId });

    if (query.status) {
      qb.andWhere('ticket.status = :status', { status: query.status });
    }
    if (query.severity) {
      qb.andWhere('ticket.severity = :severity', { severity: query.severity });
    }
    if (query.sourceType) {
      qb.andWhere('ticket.source_type = :sourceType', { sourceType: query.sourceType });
    }
    if (query.categoryId) {
      qb.andWhere('ticket.category_id = :categoryId', { categoryId: query.categoryId });
    }
    if (query.assigneeId) {
      qb.andWhere('ticket.assignee_id = :assigneeId', { assigneeId: query.assigneeId });
    }
    if (query.search?.trim()) {
      const term = `%${query.search.trim()}%`;
      qb.andWhere('(ticket.title ILIKE :term OR ticket.description ILIKE :term)', { term });
    }

    return qb;
  }

  private escapeCsvCell(value: string): string {
    if (/[",\n\r]/.test(value)) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  }
}
