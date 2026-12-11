import { MigrationInterface, QueryRunner } from 'typeorm';

export class TicketsAndActivity1700000000003 implements MigrationInterface {
  name = 'TicketsAndActivity1700000000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "tickets_source_type_enum" AS ENUM ('FEEDBACK', 'AUDIT')
    `);
    await queryRunner.query(`
      CREATE TYPE "tickets_severity_enum" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')
    `);
    await queryRunner.query(`
      CREATE TYPE "tickets_status_enum" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED')
    `);
    await queryRunner.query(`
      CREATE TYPE "ticket_activity_action_enum" AS ENUM (
        'CREATED',
        'ASSIGNED',
        'STATUS_CHANGED',
        'COMMENTED'
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "tickets" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "source_type" "tickets_source_type_enum" NOT NULL,
        "source_id" uuid NOT NULL,
        "category_id" uuid,
        "title" character varying(240) NOT NULL,
        "description" text NOT NULL,
        "severity" "tickets_severity_enum" NOT NULL DEFAULT 'MEDIUM',
        "status" "tickets_status_enum" NOT NULL DEFAULT 'OPEN',
        "assignee_id" uuid,
        "due_at" TIMESTAMP WITH TIME ZONE,
        "resolved_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_tickets_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_tickets_tenant_id" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_tickets_category_id" FOREIGN KEY ("category_id")
          REFERENCES "categories"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_tickets_assignee_id" FOREIGN KEY ("assignee_id")
          REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_tickets_tenant_status_created"
        ON "tickets" ("tenant_id", "status", "created_at")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_tickets_tenant_assignee"
        ON "tickets" ("tenant_id", "assignee_id")
    `);

    await queryRunner.query(`
      CREATE TABLE "ticket_activity" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "ticket_id" uuid NOT NULL,
        "actor_id" uuid,
        "action" "ticket_activity_action_enum" NOT NULL,
        "meta" jsonb NOT NULL DEFAULT '{}',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ticket_activity_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_ticket_activity_ticket_id" FOREIGN KEY ("ticket_id")
          REFERENCES "tickets"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_ticket_activity_actor_id" FOREIGN KEY ("actor_id")
          REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_ticket_activity_ticket_created"
        ON "ticket_activity" ("ticket_id", "created_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_ticket_activity_ticket_created"`);
    await queryRunner.query(`DROP TABLE "ticket_activity"`);
    await queryRunner.query(`DROP INDEX "IDX_tickets_tenant_assignee"`);
    await queryRunner.query(`DROP INDEX "IDX_tickets_tenant_status_created"`);
    await queryRunner.query(`DROP TABLE "tickets"`);
    await queryRunner.query(`DROP TYPE "ticket_activity_action_enum"`);
    await queryRunner.query(`DROP TYPE "tickets_status_enum"`);
    await queryRunner.query(`DROP TYPE "tickets_severity_enum"`);
    await queryRunner.query(`DROP TYPE "tickets_source_type_enum"`);
  }
}
