import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as nodemailer from 'nodemailer';
import { Repository } from 'typeorm';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { Ticket, TicketSeverity } from '../../tickets/entities/ticket.entity';

@Injectable()
export class ExternalAlertsService {
  private readonly logger = new Logger(ExternalAlertsService.name);

  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(Tenant) private readonly tenantsRepo: Repository<Tenant>,
  ) {}

  async sendHighSeverityTicketAlert(ticket: Ticket): Promise<void> {
    if (ticket.severity !== TicketSeverity.HIGH && ticket.severity !== TicketSeverity.CRITICAL) {
      return;
    }

    const tenant = await this.tenantsRepo.findOne({ where: { id: ticket.tenantId } });
    const settings = tenant?.settingsJson ?? {};

    const slackWebhookUrl =
      (typeof settings.slackWebhookUrl === 'string' && settings.slackWebhookUrl) ||
      this.configService.get<string>('SLACK_WEBHOOK_URL');

    const alertEmail = typeof settings.alertEmail === 'string' ? settings.alertEmail : undefined;

    await Promise.allSettled([
      slackWebhookUrl ? this.sendSlackAlert(slackWebhookUrl, ticket) : Promise.resolve(),
      alertEmail ? this.sendEmailAlert(alertEmail, ticket) : Promise.resolve(),
    ]);
  }

  private async sendSlackAlert(webhookUrl: string, ticket: Ticket): Promise<void> {
    try {
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: `*[${ticket.severity}] New VoiceDesk Ticket:* ${ticket.title}\nTicket ID: \`${ticket.id}\` | Source: ${ticket.sourceType}`,
        }),
      });
      if (!response.ok) {
        this.logger.warn(`Slack webhook returned HTTP ${response.status}`);
      }
    } catch (err) {
      this.logger.warn(`Slack alert failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private async sendEmailAlert(toEmail: string, ticket: Ticket): Promise<void> {
    const host = this.configService.get<string>('SMTP_HOST');
    if (!host) return;

    try {
      const transporter = nodemailer.createTransport({
        host,
        port: this.configService.get<number>('SMTP_PORT', 587),
        auth: this.configService.get<string>('SMTP_USER')
          ? {
              user: this.configService.get<string>('SMTP_USER'),
              pass: this.configService.get<string>('SMTP_PASS'),
            }
          : undefined,
      });

      await transporter.sendMail({
        from: this.configService.get<string>('SMTP_FROM', 'noreply@voicedesk.local'),
        to: toEmail,
        subject: `[${ticket.severity}] VoiceDesk Alert: ${ticket.title}`,
        text: `${ticket.description}\n\nTicket ID: ${ticket.id}`,
      });
    } catch (err) {
      this.logger.warn(`Email alert failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
