import { MigrationInterface, QueryRunner } from 'typeorm';

export class Notifications1700000000004 implements MigrationInterface {
  name = 'Notifications1700000000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "notifications" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "user_id" uuid,
        "type" character varying(80) NOT NULL,
        "payload" jsonb NOT NULL DEFAULT '{}',
        "read_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_notifications_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_notifications_tenant_id" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_notifications_user_id" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_notifications_tenant_user_created"
        ON "notifications" ("tenant_id", "user_id", "created_at")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_notifications_unread"
        ON "notifications" ("tenant_id", "user_id", "read_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_notifications_unread"`);
    await queryRunner.query(`DROP INDEX "IDX_notifications_tenant_user_created"`);
    await queryRunner.query(`DROP TABLE "notifications"`);
  }
}
