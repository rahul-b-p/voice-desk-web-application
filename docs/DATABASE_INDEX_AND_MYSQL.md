# Database Index Plan & MySQL Compatibility Note

## 1. Composite Index Plan & `EXPLAIN ANALYZE` Verification

All high-frequency tenant queries are backed by composite B-tree indexes defined in TypeORM entities and migrations:

| Table | Index Name | Columns | Primary Query Pattern |
|---|---|---|---|
| `tickets` | `IDX_tickets_tenant_status_created` | `(tenant_id, status, created_at)` | Dashboard open ticket counts & sorted ticket inbox |
| `tickets` | `IDX_tickets_tenant_assignee` | `(tenant_id, assignee_id)` | Agent workload queue |
| `feedback` | `IDX_feedback_tenant_created` | `(tenant_id, created_at)` | Time-windowed sentiment trends |
| `feedback` | `IDX_feedback_tenant_category_sentiment` | `(tenant_id, category_id, sentiment)` | Category breakdown & sentiment filtering |
| `audits` | `IDX_audits_tenant_template_submitted` | `(tenant_id, template_id, submitted_at)` | Compliance pass-rate analytics |

### Verification Queries (`psql`)

```sql
EXPLAIN ANALYZE
SELECT id, title, severity, status, created_at
FROM tickets
WHERE tenant_id = '00000000-0000-0000-0000-000000000001'
  AND status = 'OPEN'
ORDER BY created_at DESC
LIMIT 20;

EXPLAIN ANALYZE
SELECT DATE_TRUNC('day', created_at) AS day,
       COUNT(*) FILTER (WHERE sentiment = 'NEGATIVE') AS negative
FROM feedback
WHERE tenant_id = '00000000-0000-0000-0000-000000000001'
  AND created_at >= NOW() - INTERVAL '30 days'
GROUP BY DATE_TRUNC('day', created_at);
```

Expected plan at 100k+ rows: **Index Scan / Index Only Scan** on `IDX_tickets_tenant_status_created` and **Bitmap Index Scan** on `IDX_feedback_tenant_created`, keeping p95 latency well below 500 ms (and < 10 ms on Redis cache hits).

---

## 2. MySQL 8.0 Compatibility & Migration Note

PostgreSQL is the primary database because of native `ENUM` types, `JSONB` indexing, `FILTER (WHERE ...)` aggregates, and `jsonb_array_elements_text`. If deploying against **MySQL 8.0+**:

1. **UUIDs:** Replace `uuid_generate_v4()` defaults with `CHAR(36)` and application-generated UUIDs (`crypto.randomUUID()`).
2. **JSONB -> JSON:** Replace `jsonb` columns (`settings_json`, `key_phrases`, `meta`, `schema_json`, `answers_json`, `payload`) with MySQL `JSON`.
3. **Analytics Aggregates:** Replace PostgreSQL `COUNT(*) FILTER (WHERE ...)` with `SUM(CASE WHEN ... THEN 1 ELSE 0 END)`, `DATE_TRUNC('day', created_at)` with `DATE(created_at)`, and `jsonb_array_elements_text` with `JSON_TABLE(...)`.
4. **TypeORM Driver:** Switch `type: 'postgres'` to `type: 'mysql'` in `data-source.ts` and `database.module.ts` and install `mysql2`.
