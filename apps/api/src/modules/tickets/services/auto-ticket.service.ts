import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LlmAnalysisResult } from '../../ai/ai.types';
import { Category } from '../../categories/entities/category.entity';
import { Feedback } from '../../feedback/entities/feedback.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { TicketActivity, TicketActivityAction } from '../entities/ticket-activity.entity';
import { Ticket, TicketSeverity, TicketSourceType, TicketStatus } from '../entities/ticket.entity';
import { SlaService } from './sla.service';

@Injectable()
export class AutoTicketService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly slaService: SlaService,
  ) {}

  async createFromFeedback(
    feedback: Feedback,
    analysis: LlmAnalysisResult,
  ): Promise<{ ticket: Ticket; category: Category }> {
    return this.dataSource.transaction(async (manager) => {
      const tenant = await manager.findOne(Tenant, { where: { id: feedback.tenantId } });

      let category = await manager.findOne(Category, {
        where: { tenantId: feedback.tenantId, name: analysis.category },
      });

      if (!category) {
        category = manager.create(Category, {
          tenantId: feedback.tenantId,
          name: analysis.category,
          defaultAssigneeId: null,
        });
        category = await manager.save(category);
      }

      const severity = this.slaService.mapUrgencyToSeverity(analysis.urgency);
      const dueAt = this.slaService.calculateDueDate(severity, tenant?.settingsJson);

      const ticket = manager.create(Ticket, {
        tenantId: feedback.tenantId,
        sourceType: TicketSourceType.FEEDBACK,
        sourceId: feedback.id,
        categoryId: category.id,
        title: analysis.summary.slice(0, 240),
        description:
          `${analysis.summary}\n\n` +
          `Suggested Owner: ${analysis.suggestedOwner}\n` +
          `Sentiment: ${analysis.sentiment} | Urgency: ${analysis.urgency}/5\n` +
          `Key Phrases: ${analysis.keyPhrases.join(', ')}\n\n` +
          `Transcript / Input:\n${feedback.transcript ?? feedback.text ?? ''}`,
        severity,
        status: TicketStatus.OPEN,
        assigneeId: category.defaultAssigneeId,
        dueAt,
      });

      const savedTicket = await manager.save(ticket);

      const activity = manager.create(TicketActivity, {
        ticketId: savedTicket.id,
        actorId: feedback.submitterId,
        action: TicketActivityAction.CREATED,
        meta: {
          sourceType: TicketSourceType.FEEDBACK,
          feedbackId: feedback.id,
          severity,
          suggestedOwner: analysis.suggestedOwner,
        },
      });
      await manager.save(activity);

      return { ticket: savedTicket, category };
    });
  }

  async createFromFailedAudit(params: {
    tenantId: string;
    auditId: string;
    auditorId: string;
    itemLabel: string;
    notes?: string;
    severity?: TicketSeverity;
  }): Promise<Ticket> {
    return this.dataSource.transaction(async (manager) => {
      const tenant = await manager.findOne(Tenant, { where: { id: params.tenantId } });
      const severity = params.severity ?? TicketSeverity.HIGH;
      const dueAt = this.slaService.calculateDueDate(severity, tenant?.settingsJson);

      const ticket = manager.create(Ticket, {
        tenantId: params.tenantId,
        sourceType: TicketSourceType.AUDIT,
        sourceId: params.auditId,
        title: `Audit Non-Compliance: ${params.itemLabel}`.slice(0, 240),
        description: params.notes?.trim() || `Failed checklist item "${params.itemLabel}" requires corrective action.`,
        severity,
        status: TicketStatus.OPEN,
        dueAt,
      });
      const savedTicket = await manager.save(ticket);

      const activity = manager.create(TicketActivity, {
        ticketId: savedTicket.id,
        actorId: params.auditorId,
        action: TicketActivityAction.CREATED,
        meta: {
          sourceType: TicketSourceType.AUDIT,
          auditId: params.auditId,
          itemLabel: params.itemLabel,
        },
      });
      await manager.save(activity);

      return savedTicket;
    });
  }
}
