import { TicketSeverity } from '../entities/ticket.entity';
import { SlaService } from './sla.service';

describe('SlaService', () => {
  const service = new SlaService();

  it('maps urgency 1..5 to TicketSeverity', () => {
    expect(service.mapUrgencyToSeverity(5)).toBe(TicketSeverity.CRITICAL);
    expect(service.mapUrgencyToSeverity(4)).toBe(TicketSeverity.HIGH);
    expect(service.mapUrgencyToSeverity(3)).toBe(TicketSeverity.MEDIUM);
    expect(service.mapUrgencyToSeverity(2)).toBe(TicketSeverity.LOW);
    expect(service.mapUrgencyToSeverity(1)).toBe(TicketSeverity.LOW);
  });

  it('computes default and custom tenant SLA due dates', () => {
    const base = new Date('2026-01-01T00:00:00.000Z');
    const criticalDue = service.calculateDueDate(TicketSeverity.CRITICAL, undefined, base);
    expect(criticalDue.toISOString()).toBe('2026-01-01T04:00:00.000Z');

    const customDue = service.calculateDueDate(
      TicketSeverity.HIGH,
      { slaHours: { HIGH: 12 } },
      base,
    );
    expect(customDue.toISOString()).toBe('2026-01-01T12:00:00.000Z');
  });
});
