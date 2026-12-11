import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChecklistTemplate } from '../../checklists/entities/checklist-template.entity';
import { NotificationEventType } from '../../notifications/entities/notification.entity';
import { NotificationsService } from '../../notifications/notifications.service';
import { TicketSeverity } from '../../tickets/entities/ticket.entity';
import { AutoTicketService } from '../../tickets/services/auto-ticket.service';
import { ListAuditsQueryDto, SubmitAuditDto } from '../dto/audit.dto';
import { Audit } from '../entities/audit.entity';
import { AuditScoringService } from './audit-scoring.service';

@Injectable()
export class AuditsService {
  constructor(
    @InjectRepository(Audit) private readonly auditsRepo: Repository<Audit>,
    @InjectRepository(ChecklistTemplate)
    private readonly templatesRepo: Repository<ChecklistTemplate>,
    private readonly scoringService: AuditScoringService,
    private readonly autoTicketService: AutoTicketService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  async submit(tenantId: string, auditorId: string, dto: SubmitAuditDto) {
    const template = await this.templatesRepo.findOne({
      where: { id: dto.templateId, tenantId },
    });
    if (!template) {
      throw new NotFoundException('Checklist template not found');
    }

    const evaluation = this.scoringService.evaluate(template.schemaJson, dto.answers);

    const audit = this.auditsRepo.create({
      tenantId,
      templateId: template.id,
      auditorId,
      answersJson: dto.answers,
      score: evaluation.score,
    });
    const savedAudit = await this.auditsRepo.save(audit);

    const createdTicketIds: string[] = [];
    for (const failed of evaluation.failedItems) {
      const ticket = await this.autoTicketService.createFromFailedAudit({
        tenantId,
        auditId: savedAudit.id,
        auditorId,
        itemLabel: failed.label,
        notes: failed.notes,
        severity: TicketSeverity.HIGH,
      });
      createdTicketIds.push(ticket.id);

      await this.notificationsService?.notify({
        tenantId,
        type: NotificationEventType.AUDIT_FAILED_ITEM,
        payload: {
          auditId: savedAudit.id,
          templateId: template.id,
          fieldId: failed.fieldId,
          label: failed.label,
          ticketId: ticket.id,
        },
      });
    }

    return {
      audit: savedAudit,
      evaluation,
      createdTicketIds,
    };
  }

  async list(tenantId: string, query: ListAuditsQueryDto) {
    const qb = this.auditsRepo
      .createQueryBuilder('audit')
      .leftJoinAndSelect('audit.template', 'template')
      .where('audit.tenant_id = :tenantId', { tenantId });

    if (query.templateId) {
      qb.andWhere('audit.template_id = :templateId', { templateId: query.templateId });
    }

    const [items, total] = await qb
      .orderBy('audit.submitted_at', 'DESC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();

    return {
      items,
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async exportCsv(tenantId: string, query: ListAuditsQueryDto): Promise<string> {
    const qb = this.auditsRepo
      .createQueryBuilder('audit')
      .leftJoinAndSelect('audit.template', 'template')
      .leftJoinAndSelect('audit.auditor', 'auditor')
      .where('audit.tenant_id = :tenantId', { tenantId });

    if (query.templateId) {
      qb.andWhere('audit.template_id = :templateId', { templateId: query.templateId });
    }

    const items = await qb.orderBy('audit.submitted_at', 'DESC').take(5000).getMany();
    const headers = ['id', 'templateName', 'templateVersion', 'auditorEmail', 'score', 'submittedAt'];

    const rows = items.map((a) =>
      [
        a.id,
        a.template?.name ?? '',
        a.template?.version ?? '',
        a.auditor?.email ?? '',
        a.score,
        a.submittedAt.toISOString(),
      ]
        .map((cell) => this.escapeCsvCell(String(cell)))
        .join(','),
    );

    return [headers.join(','), ...rows].join('\n');
  }

  async findById(tenantId: string, auditId: string): Promise<Audit> {
    const audit = await this.auditsRepo.findOne({
      where: { id: auditId, tenantId },
      relations: ['template'],
    });
    if (!audit) {
      throw new NotFoundException('Audit not found');
    }
    return audit;
  }

  private escapeCsvCell(value: string): string {
    if (/[",\n\r]/.test(value)) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  }
}
