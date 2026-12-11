import { MigrationInterface, QueryRunner } from 'typeorm';

export class ChecklistsAndAudits1700000000005 implements MigrationInterface {
  name = 'ChecklistsAndAudits1700000000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "checklist_templates" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "template_group_id" uuid NOT NULL,
        "name" character varying(160) NOT NULL,
        "version" integer NOT NULL DEFAULT 1,
        "schema_json" jsonb NOT NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_checklist_templates_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_checklist_templates_tenant_id" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_checklist_templates_group_version"
        ON "checklist_templates" ("tenant_id", "template_group_id", "version")
    `);

    await queryRunner.query(`
      CREATE TABLE "audits" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "template_id" uuid NOT NULL,
        "auditor_id" uuid NOT NULL,
        "answers_json" jsonb NOT NULL,
        "score" double precision NOT NULL,
        "submitted_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_audits_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_audits_tenant_id" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_audits_template_id" FOREIGN KEY ("template_id")
          REFERENCES "checklist_templates"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_audits_auditor_id" FOREIGN KEY ("auditor_id")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_audits_tenant_template_submitted"
        ON "audits" ("tenant_id", "template_id", "submitted_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_audits_tenant_template_submitted"`);
    await queryRunner.query(`DROP TABLE "audits"`);
    await queryRunner.query(`DROP INDEX "UQ_checklist_templates_group_version"`);
    await queryRunner.query(`DROP TABLE "checklist_templates"`);
  }
}
