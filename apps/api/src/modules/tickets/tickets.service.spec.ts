import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { ListTicketsQueryDto } from './dto/ticket.dto';
import { TicketActivity, TicketActivityAction } from './entities/ticket-activity.entity';
import { Ticket, TicketSeverity, TicketSourceType, TicketStatus } from './entities/ticket.entity';
import { TicketsService } from './tickets.service';

describe('TicketsService', () => {
  let service: TicketsService;

  const managerMock = {
    findOne: jest.fn(),
    save: jest.fn(async (entity) => entity),
    create: jest.fn((_entity, data) => data),
  };

  const dataSource = {
    transaction: jest.fn(async (cb: (m: typeof managerMock) => unknown) => cb(managerMock)),
  };

  const ticketsRepo = {
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
  };

  const activityRepo = {
    find: jest.fn(),
    create: jest.fn((data) => data),
    save: jest.fn(async (entity) => entity),
  };

  const usersRepo = {
    findOne: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        TicketsService,
        { provide: DataSource, useValue: dataSource },
        { provide: getRepositoryToken(Ticket), useValue: ticketsRepo },
        { provide: getRepositoryToken(TicketActivity), useValue: activityRepo },
        { provide: getRepositoryToken(User), useValue: usersRepo },
      ],
    }).compile();

    service = module.get(TicketsService);
  });

  it('rejects assigning a user from another tenant', async () => {
    usersRepo.findOne.mockResolvedValue(null);
    await expect(service.assign('tenant-a', 'ticket-1', 'actor-1', 'user-b')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('sets resolvedAt and logs activity when status changes to RESOLVED', async () => {
    const ticket = {
      id: 'ticket-1',
      tenantId: 'tenant-a',
      status: TicketStatus.OPEN,
      resolvedAt: null,
    };
    managerMock.findOne.mockResolvedValue(ticket);

    const updated = await service.updateStatus('tenant-a', 'ticket-1', 'actor-1', TicketStatus.RESOLVED);

    expect(updated.status).toBe(TicketStatus.RESOLVED);
    expect(updated.resolvedAt).toBeInstanceOf(Date);
    expect(managerMock.create).toHaveBeenCalledWith(
      TicketActivity,
      expect.objectContaining({
        action: TicketActivityAction.STATUS_CHANGED,
        meta: { previousStatus: TicketStatus.OPEN, nextStatus: TicketStatus.RESOLVED },
      }),
    );
  });

  it('escapes commas and quotes in CSV export', async () => {
    const qb = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        {
          id: 't1',
          title: 'Billing "double", charge',
          severity: TicketSeverity.HIGH,
          status: TicketStatus.OPEN,
          sourceType: TicketSourceType.FEEDBACK,
          category: { name: 'Billing' },
          assignee: { email: 'agent@acme.com' },
          dueAt: null,
          resolvedAt: null,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      ]),
    };
    ticketsRepo.createQueryBuilder.mockReturnValue(qb);

    const csv = await service.exportCsv('tenant-a', new ListTicketsQueryDto());
    expect(csv).toContain('"Billing ""double"", charge"');
  });
});
