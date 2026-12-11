import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { AnalyticsFilterDto } from './dto/analytics.dto';

const CACHE_TTL_SECONDS = 60;

@Injectable()
export class AnalyticsService implements OnModuleDestroy {
  private readonly logger = new Logger(AnalyticsService.name);
  private readonly redis: Redis;

  constructor(
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
  ) {
    this.redis = new Redis({
      host: this.configService.get<string>('REDIS_HOST', 'localhost'),
      port: this.configService.get<number>('REDIS_PORT', 6379),
      password: this.configService.get<string>('REDIS_PASSWORD') || undefined,
      tls: this.configService.get<boolean>('REDIS_TLS', false) ? {} : undefined,
      lazyConnect: true,
      maxRetriesPerRequest: 1,
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis.quit().catch(() => undefined);
  }

  async getSummary(tenantId: string, filter: AnalyticsFilterDto) {
    return this.withCache(tenantId, 'summary', filter, async () => {
      const { fromDate, toDate } = this.resolveDates(filter);

      const feedbackParams: unknown[] = [tenantId, fromDate, toDate];
      let feedbackCatClause = '';
      if (filter.categoryId) {
        feedbackParams.push(filter.categoryId);
        feedbackCatClause = `AND category_id = $${feedbackParams.length}`;
      }

      const [feedbackRow] = await this.dataSource.query(
        `SELECT COUNT(*)::int AS total_feedback
         FROM feedback
         WHERE tenant_id = $1 AND created_at BETWEEN $2 AND $3 ${feedbackCatClause}`,
        feedbackParams,
      );

      const ticketParams: unknown[] = [tenantId, fromDate, toDate];
      let ticketCatClause = '';
      if (filter.categoryId) {
        ticketParams.push(filter.categoryId);
        ticketCatClause = `AND category_id = $${ticketParams.length}`;
      }

      const [ticketRow] = await this.dataSource.query(
        `SELECT
           COUNT(*) FILTER (WHERE status IN ('OPEN', 'IN_PROGRESS'))::int AS open_tickets,
           COALESCE(
             ROUND(AVG(EXTRACT(EPOCH FROM (resolved_at - created_at)) / 3600.0)
               FILTER (WHERE resolved_at IS NOT NULL)::numeric, 2),
             0
           )::float AS avg_resolution_hours
         FROM tickets
         WHERE tenant_id = $1 AND created_at BETWEEN $2 AND $3 ${ticketCatClause}`,
        ticketParams,
      );

      const [auditRow] = await this.dataSource.query(
        `SELECT
           COUNT(*)::int AS total_audits,
           COALESCE(ROUND(AVG(score)::numeric, 2), 0)::float AS audit_pass_rate
         FROM audits
         WHERE tenant_id = $1 AND submitted_at BETWEEN $2 AND $3`,
        [tenantId, fromDate, toDate],
      );

      const ticketsBySeverity = await this.dataSource.query(
        `SELECT severity, COUNT(*)::int AS count
         FROM tickets
         WHERE tenant_id = $1 AND created_at BETWEEN $2 AND $3 ${ticketCatClause}
         GROUP BY severity`,
        ticketParams,
      );

      const topKeywords = await this.dataSource.query(
        `SELECT phrase, COUNT(*)::int AS count
         FROM (
           SELECT jsonb_array_elements_text(key_phrases) AS phrase
           FROM feedback
           WHERE tenant_id = $1
             AND created_at BETWEEN $2 AND $3
             AND key_phrases IS NOT NULL
             ${feedbackCatClause}
         ) kw
         GROUP BY phrase
         ORDER BY count DESC
         LIMIT 10`,
        feedbackParams,
      );

      return {
        kpis: {
          totalFeedback: feedbackRow?.total_feedback ?? 0,
          openTickets: ticketRow?.open_tickets ?? 0,
          avgResolutionHours: ticketRow?.avg_resolution_hours ?? 0,
          auditPassRate: auditRow?.audit_pass_rate ?? 0,
          totalAudits: auditRow?.total_audits ?? 0,
        },
        ticketsBySeverity,
        topKeywords,
      };
    });
  }

  async getTrends(tenantId: string, filter: AnalyticsFilterDto) {
    return this.withCache(tenantId, 'trends', filter, async () => {
      const { fromDate, toDate } = this.resolveDates(filter);
      const params: unknown[] = [tenantId, fromDate, toDate];
      let catClause = '';
      if (filter.categoryId) {
        params.push(filter.categoryId);
        catClause = `AND category_id = $${params.length}`;
      }

      const rows = await this.dataSource.query(
        `SELECT
           TO_CHAR(DATE_TRUNC('day', created_at), 'YYYY-MM-DD') AS day,
           COUNT(*) FILTER (WHERE sentiment = 'POSITIVE')::int AS positive,
           COUNT(*) FILTER (WHERE sentiment = 'NEUTRAL')::int AS neutral,
           COUNT(*) FILTER (WHERE sentiment = 'NEGATIVE')::int AS negative
         FROM feedback
         WHERE tenant_id = $1 AND created_at BETWEEN $2 AND $3 ${catClause}
         GROUP BY DATE_TRUNC('day', created_at)
         ORDER BY DATE_TRUNC('day', created_at) ASC`,
        params,
      );

      return { sentimentTrend: rows };
    });
  }

  async getCategoryBreakdown(tenantId: string, filter: AnalyticsFilterDto) {
    return this.withCache(tenantId, 'categories', filter, async () => {
      const { fromDate, toDate } = this.resolveDates(filter);
      const rows = await this.dataSource.query(
        `SELECT
           COALESCE(c.name, 'Uncategorized') AS category,
           COUNT(f.id)::int AS count
         FROM feedback f
         LEFT JOIN categories c ON c.id = f.category_id
         WHERE f.tenant_id = $1 AND f.created_at BETWEEN $2 AND $3
         GROUP BY COALESCE(c.name, 'Uncategorized')
         ORDER BY count DESC`,
        [tenantId, fromDate, toDate],
      );

      return { complaintsByCategory: rows };
    });
  }

  async invalidateTenant(tenantId: string): Promise<void> {
    try {
      if (this.redis.status === 'wait') {
        await this.redis.connect();
      }
      const keys = await this.redis.keys(`analytics:${tenantId}:*`);
      if (keys.length > 0) {
        await this.redis.del(...keys);
      }
    } catch (err) {
      this.logger.warn(`Redis cache invalidation skipped: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private resolveDates(filter: AnalyticsFilterDto): { fromDate: Date; toDate: Date } {
    const toDate = filter.to ? new Date(filter.to) : new Date();
    const fromDate = filter.from
      ? new Date(filter.from)
      : new Date(toDate.getTime() - 30 * 24 * 60 * 60 * 1000);
    return { fromDate, toDate };
  }

  private async withCache<T>(
    tenantId: string,
    scope: string,
    filter: AnalyticsFilterDto,
    loader: () => Promise<T>,
  ): Promise<T> {
    const hash = createHash('sha1').update(JSON.stringify(filter)).digest('hex');
    const key = `analytics:${tenantId}:${scope}:${hash}`;

    try {
      if (this.redis.status === 'wait') {
        await this.redis.connect();
      }
      const cached = await this.redis.get(key);
      if (cached) {
        return JSON.parse(cached) as T;
      }
    } catch {
      // Fall back to direct DB query when Redis is unavailable
    }

    const data = await loader();

    try {
      await this.redis.set(key, JSON.stringify(data), 'EX', CACHE_TTL_SECONDS);
    } catch {
      // Ignore cache write errors
    }

    return data;
  }
}
