import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import AppDataSource from './data-source';
import { Audit } from '../modules/audits/entities/audit.entity';
import { Category } from '../modules/categories/entities/category.entity';
import {
  ChecklistFieldType,
  ChecklistTemplate,
} from '../modules/checklists/entities/checklist-template.entity';
import {
  Feedback,
  FeedbackSentiment,
  FeedbackStatus,
  FeedbackType,
} from '../modules/feedback/entities/feedback.entity';
import { Tenant, TenantPlan } from '../modules/tenants/entities/tenant.entity';
import { TicketActivity, TicketActivityAction } from '../modules/tickets/entities/ticket-activity.entity';
import {
  Ticket,
  TicketSeverity,
  TicketSourceType,
  TicketStatus,
} from '../modules/tickets/entities/ticket.entity';
import { User, UserRole, UserStatus } from '../modules/users/entities/user.entity';

async function seed() {
  await AppDataSource.initialize();

  const tenantRepo = AppDataSource.getRepository(Tenant);
  const userRepo = AppDataSource.getRepository(User);
  const categoryRepo = AppDataSource.getRepository(Category);
  const feedbackRepo = AppDataSource.getRepository(Feedback);
  const ticketRepo = AppDataSource.getRepository(Ticket);
  const activityRepo = AppDataSource.getRepository(TicketActivity);
  const checklistRepo = AppDataSource.getRepository(ChecklistTemplate);
  const auditRepo = AppDataSource.getRepository(Audit);

  const existing = await tenantRepo.findOne({ where: { slug: 'acme-support' } });
  if (existing) {
    console.log('Seed data already exists for acme-support. Skipping.');
    await AppDataSource.destroy();
    return;
  }

  const passwordHash = await argon2.hash('DemoPass123!');

  const acme = await tenantRepo.save(
    tenantRepo.create({
      name: 'Acme Support',
      slug: 'acme-support',
      plan: TenantPlan.PRO,
      settingsJson: { slaHours: { CRITICAL: 4, HIGH: 24 } },
    }),
  );

  const admin = await userRepo.save(
    userRepo.create({
      tenantId: acme.id,
      email: 'admin@acme.test',
      fullName: 'Acme Admin',
      passwordHash,
      role: UserRole.TENANT_ADMIN,
      status: UserStatus.ACTIVE,
    }),
  );

  const agent = await userRepo.save(
    userRepo.create({
      tenantId: acme.id,
      email: 'agent@acme.test',
      fullName: 'Alex Agent',
      passwordHash,
      role: UserRole.AGENT,
      status: UserStatus.ACTIVE,
    }),
  );

  const auditor = await userRepo.save(
    userRepo.create({
      tenantId: acme.id,
      email: 'auditor@acme.test',
      fullName: 'Sam Auditor',
      passwordHash,
      role: UserRole.AUDITOR,
      status: UserStatus.ACTIVE,
    }),
  );

  const billingCat = await categoryRepo.save(
    categoryRepo.create({
      tenantId: acme.id,
      name: 'Billing',
      defaultAssigneeId: agent.id,
    }),
  );

  const fb = await feedbackRepo.save(
    feedbackRepo.create({
      tenantId: acme.id,
      submitterId: admin.id,
      type: FeedbackType.CUSTOMER_COMPLAINT,
      text: 'Customer charged twice during checkout.',
      summary: 'Duplicate checkout charge reported',
      sentiment: FeedbackSentiment.NEGATIVE,
      urgency: 5,
      keyPhrases: ['checkout', 'duplicate charge'],
      categoryId: billingCat.id,
      status: FeedbackStatus.PROCESSED,
    }),
  );

  const ticket = await ticketRepo.save(
    ticketRepo.create({
      tenantId: acme.id,
      sourceType: TicketSourceType.FEEDBACK,
      sourceId: fb.id,
      categoryId: billingCat.id,
      title: 'Duplicate checkout charge reported',
      description: 'Investigate payment gateway idempotency key for customer checkout.',
      severity: TicketSeverity.CRITICAL,
      status: TicketStatus.OPEN,
      assigneeId: agent.id,
      dueAt: new Date(Date.now() + 4 * 60 * 60 * 1000),
    }),
  );

  await activityRepo.save(
    activityRepo.create({
      ticketId: ticket.id,
      actorId: admin.id,
      action: TicketActivityAction.CREATED,
      meta: { seeded: true },
    }),
  );

  const template = await checklistRepo.save(
    checklistRepo.create({
      tenantId: acme.id,
      templateGroupId: randomUUID(),
      name: 'Daily Store Safety Audit',
      version: 1,
      isActive: true,
      schemaJson: [
        {
          id: 'exits_clear',
          label: 'Emergency exits unobstructed',
          type: ChecklistFieldType.YES_NO,
          required: true,
          expectedBoolean: true,
        },
        {
          id: 'cleanliness',
          label: 'Lobby cleanliness rating (1-5)',
          type: ChecklistFieldType.RATING,
          required: true,
          minRatingPass: 3,
        },
      ],
    }),
  );

  await auditRepo.save(
    auditRepo.create({
      tenantId: acme.id,
      templateId: template.id,
      auditorId: auditor.id,
      answersJson: [
        { fieldId: 'exits_clear', value: true },
        { fieldId: 'cleanliness', value: 5 },
      ],
      score: 100,
    }),
  );

  console.log('Seeded VoiceDesk demo tenant: acme-support (admin@acme.test / DemoPass123!)');
  await AppDataSource.destroy();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
