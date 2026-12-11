import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Category } from '../../categories/entities/category.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { User } from '../../users/entities/user.entity';
import { ProcessingJob } from './processing-job.entity';

export enum FeedbackType {
  CUSTOMER_COMPLAINT = 'CUSTOMER_COMPLAINT',
  CUSTOMER_FEEDBACK = 'CUSTOMER_FEEDBACK',
  EMPLOYEE_REQUEST = 'EMPLOYEE_REQUEST',
  SUGGESTION = 'SUGGESTION',
}

export enum FeedbackSentiment {
  POSITIVE = 'POSITIVE',
  NEUTRAL = 'NEUTRAL',
  NEGATIVE = 'NEGATIVE',
}

export enum FeedbackStatus {
  QUEUED = 'QUEUED',
  TRANSCRIBING = 'TRANSCRIBING',
  ANALYZING = 'ANALYZING',
  PROCESSED = 'PROCESSED',
  FAILED = 'FAILED',
}

@Entity('feedback')
@Index('IDX_feedback_tenant_created', ['tenantId', 'createdAt'])
@Index('IDX_feedback_tenant_category_sentiment', ['tenantId', 'categoryId', 'sentiment'])
export class Feedback {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @ManyToOne(() => Tenant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tenant_id' })
  tenant!: Tenant;

  @Column({ name: 'submitter_id', type: 'uuid' })
  submitterId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'submitter_id' })
  submitter!: User;

  @Column({ type: 'enum', enum: FeedbackType })
  type!: FeedbackType;

  @Column({ type: 'text', nullable: true })
  text!: string | null;

  @Column({ name: 'audio_url', type: 'varchar', length: 1024, nullable: true })
  audioUrl!: string | null;

  @Column({ name: 'audio_duration_sec', type: 'double precision', nullable: true })
  audioDurationSec!: number | null;

  @Column({ type: 'text', nullable: true })
  transcript!: string | null;

  @Column({ type: 'text', nullable: true })
  summary!: string | null;

  @Column({ type: 'enum', enum: FeedbackSentiment, nullable: true })
  sentiment!: FeedbackSentiment | null;

  @Column({ type: 'smallint', nullable: true })
  urgency!: number | null;

  @Column({ name: 'key_phrases', type: 'jsonb', nullable: true })
  keyPhrases!: string[] | null;

  @Column({ name: 'category_id', type: 'uuid', nullable: true })
  categoryId!: string | null;

  @ManyToOne(() => Category, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'category_id' })
  category!: Category | null;

  @Column({ type: 'enum', enum: FeedbackStatus, default: FeedbackStatus.QUEUED })
  status!: FeedbackStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @OneToMany(() => ProcessingJob, (job) => job.feedback)
  processingJobs!: ProcessingJob[];
}
