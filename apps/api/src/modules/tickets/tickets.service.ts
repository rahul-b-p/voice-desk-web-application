import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ListTicketsQueryDto } from './dto/ticket.dto';
import { TicketActivity } from './entities/ticket-activity.entity';
import { Ticket } from './entities/ticket.entity';

const SORT_COLUMN_MAP: Record<ListTicketsQueryDto['sortBy'], string> = {
  createdAt: 'ticket.created_at',
  dueAt: 'ticket.due_at',
  severity: 'ticket.severity',
  status: 'ticket.status',
};

@Injectable()
export class TicketsService {
  constructor(
    @InjectRepository(Ticket) private readonly ticketsRepo: Repository<Ticket>,
    @InjectRepository(TicketActivity) private readonly activityRepo: Repository<TicketActivity>,
  ) {}

  async list(tenantId: string, query: ListTicketsQueryDto) {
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
}
