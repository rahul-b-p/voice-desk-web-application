# VoiceDesk

Multi-tenant voice feedback, AI analysis, auto-ticketing, real-time alerts, and compliance audit platform built with **NestJS**, **Next.js**, **PostgreSQL (TypeORM)**, **Redis / BullMQ**, **Socket.IO**, **MinIO/S3**, and **Docker**.

## Architecture

```mermaid
flowchart LR
  Web["Next.js Web (3000)"] -->|REST + JWT| Api["NestJS API (4000)"]
  Web <-->|Socket.IO /ws| Api
  Api -->|Audio WAV| MinIO["MinIO / S3"]
  Api -->|Enqueue Job| Redis["Redis + BullMQ"]
  Api -->|Queries & Migrations| PG["PostgreSQL 16"]
  Redis -->|Consume| Worker["BullMQ Worker"]
  Worker -->|STT| AI["Whisper / Deepgram + LLM"]
  Worker -->|Auto-Ticket & Audit| PG
  Worker -->|Live Events| Api
```

## Key Features

- **Multi-Tenancy & RBAC:** Strict `tenant_id` isolation via `TenantGuard`, 6 roles (`SUPER_ADMIN`, `TENANT_ADMIN`, `MANAGER`, `AGENT`, `AUDITOR`, `SUBMITTER`), Argon2 password hashing, and rotating refresh tokens with reuse detection.
- **Voice & Text Ingestion:** Multipart audio uploads (`mp3`, `wav`, `m4a`, `webm` up to 25 MB), `ffmpeg` normalization to 16 kHz mono WAV, and MinIO/S3 object storage.
- **Async AI Pipeline:** BullMQ worker transcribes audio via Whisper/Deepgram (with deterministic `mock` mode for local dev), extracts summary/sentiment/urgency/category/key phrases via LLM JSON mode, and auto-creates SLA-tracked tickets.
- **Ticketing & Audit Trail:** Filtering, sorting, pagination, assignment, status transitions, comments, chronological `ticket_activity` logs, and RFC 4180 CSV export.
- **Dynamic Checklists & Audits:** Versioned JSON form schemas (`yes_no`, `rating`, `text`, `number`, `single_select`, `multi_select`, `photo`), automated compliance scoring, and corrective-action tickets on failed items.
- **Real-Time Alerts & Analytics:** JWT-authenticated Socket.IO `/ws` gateway with per-tenant rooms, Slack webhook & SMTP email alerts for high-severity tickets, and Redis-cached analytics endpoints visualized with Recharts.

## Quick Start (Docker Compose)

```bash
cp .env.example .env
docker compose up -d --build
```

Run database migrations and seed demo data:

```bash
npm install
npm run migration:run
npm --workspace=apps/api run seed
```

- **Web App:** http://localhost:3000 (`acme-support` / `admin@acme.test` / `DemoPass123!`)
- **API Swagger Docs:** http://localhost:4000/api/docs
- **Health Check:** http://localhost:4000/health/ready
- **MinIO Console:** http://localhost:9001

## Local Development

```bash
docker compose up -d postgres redis minio minio-init
npm install
npm run migration:run
npm run dev:api
npm --workspace=apps/api run start:worker
npm run dev:web
```

## Testing

```bash
npm run test:api
npm --workspace=apps/api run test:cov
npm --workspace=apps/api run test:e2e
```

## Documentation

- [Index Plan & MySQL Compatibility Note](docs/DATABASE_INDEX_AND_MYSQL.md)
- [Postman Collection](docs/VoiceDesk.postman_collection.json)
