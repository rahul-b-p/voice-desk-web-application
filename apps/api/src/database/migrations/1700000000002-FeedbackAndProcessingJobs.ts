import { MigrationInterface, QueryRunner } from 'typeorm';

export class FeedbackAndProcessingJobs1700000000002 implements MigrationInterface {
  name = 'FeedbackAndProcessingJobs1700000000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "feedback_type_enum" AS ENUM (
        'CUSTOMER_COMPLAINT',
        'CUSTOMER_FEEDBACK',
        'EMPLOYEE_REQUEST',
        'SUGGESTION'
      )
    `);
    await queryRunner.query(`
      CREATE TYPE "feedback_sentiment_enum" AS ENUM ('POSITIVE', 'NEUTRAL', 'NEGATIVE')
    `);
    await queryRunner.query(`
      CREATE TYPE "feedback_status_enum" AS ENUM (
        'QUEUED',
        'TRANSCRIBING',
        'ANALYZING',
        'PROCESSED',
        'FAILED'
      )
    `);
    await queryRunner.query(`
      CREATE TYPE "processing_jobs_status_enum" AS ENUM (
        'QUEUED',
        'TRANSCRIBING',
        'ANALYZING',
        'COMPLETED',
        'FAILED'
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "feedback" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" uuid NOT NULL,
        "submitter_id" uuid NOT NULL,
        "type" "feedback_type_enum" NOT NULL,
        "text" text,
        "audio_url" character varying(1024),
        "audio_duration_sec" double precision,
        "transcript" text,
        "summary" text,
        "sentiment" "feedback_sentiment_enum",
        "urgency" smallint,
        "key_phrases" jsonb,
        "category_id" uuid,
        "status" "feedback_status_enum" NOT NULL DEFAULT 'QUEUED',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_feedback_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_feedback_tenant_id" FOREIGN KEY ("tenant_id")
          REFERENCES "tenants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_feedback_submitter_id" FOREIGN KEY ("submitter_id")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_feedback_category_id" FOREIGN KEY ("category_id")
          REFERENCES "categories"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_feedback_tenant_created" ON "feedback" ("tenant_id", "created_at")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_feedback_tenant_category_sentiment"
        ON "feedback" ("tenant_id", "category_id", "sentiment")
    `);

    await queryRunner.query(`
      CREATE TABLE "processing_jobs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "feedback_id" uuid NOT NULL,
        "bull_job_id" character varying(120),
        "status" "processing_jobs_status_enum" NOT NULL DEFAULT 'QUEUED',
        "attempts" integer NOT NULL DEFAULT 0,
        "error" text,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_processing_jobs_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_processing_jobs_feedback_id" FOREIGN KEY ("feedback_id")
          REFERENCES "feedback"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_processing_jobs_feedback_id" ON "processing_jobs" ("feedback_id")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_processing_jobs_status" ON "processing_jobs" ("status")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_processing_jobs_status"`);
    await queryRunner.query(`DROP INDEX "IDX_processing_jobs_feedback_id"`);
    await queryRunner.query(`DROP TABLE "processing_jobs"`);
    await queryRunner.query(`DROP INDEX "IDX_feedback_tenant_category_sentiment"`);
    await queryRunner.query(`DROP INDEX "IDX_feedback_tenant_created"`);
    await queryRunner.query(`DROP TABLE "feedback"`);
    await queryRunner.query(`DROP TYPE "processing_jobs_status_enum"`);
    await queryRunner.query(`DROP TYPE "feedback_status_enum"`);
    await queryRunner.query(`DROP TYPE "feedback_sentiment_enum"`);
    await queryRunner.query(`DROP TYPE "feedback_type_enum"`);
  }
}
