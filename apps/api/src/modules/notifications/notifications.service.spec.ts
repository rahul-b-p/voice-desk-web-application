import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Notification, NotificationEventType } from './entities/notification.entity';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  let service: NotificationsService;
  const repo = {
    create: jest.fn((data) => ({ id: 'notif-1', ...data })),
    save: jest.fn(async (entity) => entity),
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: getRepositoryToken(Notification), useValue: repo },
      ],
    }).compile();

    service = module.get(NotificationsService);
  });

  it('persists notification and broadcasts to tenant room when userId is omitted', async () => {
    const broadcaster = {
      emitToTenant: jest.fn(),
      emitToUser: jest.fn(),
    };
    service.registerBroadcaster(broadcaster);

    await service.notify({
      tenantId: 'tenant-1',
      type: NotificationEventType.TICKET_CREATED,
      payload: { ticketId: 't-1' },
    });

    expect(repo.save).toHaveBeenCalled();
    expect(broadcaster.emitToTenant).toHaveBeenCalledWith(
      'tenant-1',
      NotificationEventType.TICKET_CREATED,
      expect.objectContaining({ id: 'notif-1' }),
    );
  });

  it('broadcasts to specific user room when userId is provided', async () => {
    const broadcaster = {
      emitToTenant: jest.fn(),
      emitToUser: jest.fn(),
    };
    service.registerBroadcaster(broadcaster);

    await service.notify({
      tenantId: 'tenant-1',
      userId: 'user-9',
      type: NotificationEventType.TICKET_ASSIGNED,
      payload: { ticketId: 't-1' },
    });

    expect(broadcaster.emitToUser).toHaveBeenCalledWith(
      'user-9',
      NotificationEventType.TICKET_ASSIGNED,
      expect.objectContaining({ userId: 'user-9' }),
    );
  });
});
