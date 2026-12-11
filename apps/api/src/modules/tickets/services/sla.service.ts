import { Injectable } from '@nestjs/common';
import { TicketSeverity } from '../entities/ticket.entity';

const DEFAULT_SLA_HOURS: Record<TicketSeverity, number> = {
  [TicketSeverity.CRITICAL]: 4,
  [TicketSeverity.HIGH]: 24,
  [TicketSeverity.MEDIUM]: 72,
  [TicketSeverity.LOW]: 168,
};

@Injectable()
export class SlaService {
  mapUrgencyToSeverity(urgency: number): TicketSeverity {
    if (urgency >= 5) return TicketSeverity.CRITICAL;
    if (urgency === 4) return TicketSeverity.HIGH;
    if (urgency === 3) return TicketSeverity.MEDIUM;
    return TicketSeverity.LOW;
  }

  calculateDueDate(
    severity: TicketSeverity,
    tenantSettings?: Record<string, unknown>,
    fromDate = new Date(),
  ): Date {
    const customSla = tenantSettings?.slaHours as Partial<Record<TicketSeverity, number>> | undefined;
    const hours =
      customSla && typeof customSla[severity] === 'number' && customSla[severity]! > 0
        ? customSla[severity]!
        : DEFAULT_SLA_HOURS[severity];

    return new Date(fromDate.getTime() + hours * 60 * 60 * 1000);
  }
}
