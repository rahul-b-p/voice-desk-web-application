import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Feedback } from './feedback.entity';

export enum ProcessingJobStatus {
  QUEUED = 'QUEUED',
  TRANSCRIBING = 'TRANSCRIBING',
  ANALYZING = 'ANALYZING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

@Entity('processing_jobs')
@Index('IDX_processing_jobs_feedback_id', ['feedbackId'])
@Index('IDX_processing_jobs_status', ['status'])
export class ProcessingJob {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'feedback_id', type: 'uuid' })
  feedbackId!: string;

  @ManyToOne(() => Feedback, (feedback) => feedback.processingJobs, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'feedback_id' })
  feedback!: Feedback;

  @Column({ name: 'bull_job_id', type: 'varchar', length: 120, nullable: true })
  bullJobId!: string | null;

  @Column({ type: 'enum', enum: ProcessingJobStatus, default: ProcessingJobStatus.QUEUED })
  status!: ProcessingJobStatus;

  @Column({ type: 'integer', default: 0 })
  attempts!: number;

  @Column({ type: 'text', nullable: true })
  error!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
