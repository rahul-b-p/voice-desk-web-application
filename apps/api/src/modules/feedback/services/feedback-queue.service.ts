import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import { Repository } from 'typeorm';
import { ProcessingJob, ProcessingJobStatus } from '../entities/processing-job.entity';
import {
  FEEDBACK_QUEUE,
  PROCESS_FEEDBACK_JOB,
  ProcessFeedbackJobPayload,
} from '../feedback.constants';

@Injectable()
export class FeedbackQueueService {
  constructor(
    @InjectQueue(FEEDBACK_QUEUE) private readonly queue: Queue<ProcessFeedbackJobPayload>,
    @InjectRepository(ProcessingJob) private readonly jobsRepo: Repository<ProcessingJob>,
  ) {}

  async enqueueFeedback(feedbackId: string, tenantId: string): Promise<ProcessingJob> {
    const jobRecord = this.jobsRepo.create({
      feedbackId,
      status: ProcessingJobStatus.QUEUED,
      attempts: 0,
      error: null,
    });
    const saved = await this.jobsRepo.save(jobRecord);

    const bullJob = await this.queue.add(
      PROCESS_FEEDBACK_JOB,
      {
        feedbackId,
        tenantId,
        processingJobId: saved.id,
      },
      {
        jobId: `feedback-${feedbackId}-${saved.id}`,
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    );

    saved.bullJobId = bullJob.id ? String(bullJob.id) : null;
    return this.jobsRepo.save(saved);
  }
}
