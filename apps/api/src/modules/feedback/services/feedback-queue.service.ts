import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import { Repository } from 'typeorm';
import { ProcessingJob, ProcessingJobStatus } from '../entities/processing-job.entity';
import {
  FEEDBACK_QUEUE,
  PROCESS_FEEDBACK_JOB,
  ProcessFeedbackJobPayload,
} from '../feedback.constants';
import { FeedbackProcessor } from '../processors/feedback.processor';

@Injectable()
export class FeedbackQueueService {
  private readonly logger = new Logger(FeedbackQueueService.name);

  constructor(
    @InjectQueue(FEEDBACK_QUEUE) private readonly queue: Queue<ProcessFeedbackJobPayload>,
    @InjectRepository(ProcessingJob) private readonly jobsRepo: Repository<ProcessingJob>,
    @Optional() private readonly moduleRef?: ModuleRef,
  ) {}

  async enqueueFeedback(feedbackId: string, tenantId: string): Promise<ProcessingJob> {
    const jobRecord = this.jobsRepo.create({
      feedbackId,
      status: ProcessingJobStatus.QUEUED,
      attempts: 0,
      error: null,
    });
    const saved = await this.jobsRepo.save(jobRecord);

    const payload: ProcessFeedbackJobPayload = {
      feedbackId,
      tenantId,
      processingJobId: saved.id,
    };

    try {
      const bullJob = await Promise.race([
        this.queue.add(PROCESS_FEEDBACK_JOB, payload, {
          jobId: `feedback-${feedbackId}-${saved.id}`,
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 5000,
          },
          removeOnComplete: 100,
          removeOnFail: 200,
        }),
        new Promise<null>((_, reject) =>
          setTimeout(() => reject(new Error('Redis enqueue timed out')), 2500),
        ),
      ]);

      if (bullJob?.id) {
        saved.bullJobId = String(bullJob.id);
        await this.jobsRepo.save(saved);
      }
    } catch (err) {
      this.logger.warn(
        `BullMQ enqueue fallback triggered for feedback ${feedbackId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }

    // Fallback safety net: if BullMQ worker doesn't pick up the job within 2.5s
    // (e.g. Redis TLS stall on free tiers), process in-process idempotently.
    this.scheduleFallbackExecution(payload);

    return saved;
  }

  async getQueueStats() {
    const counts = await Promise.race([
      this.queue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed'),
      new Promise<null>((_, reject) =>
        setTimeout(() => reject(new Error('Redis queue stats timed out')), 2500),
      ),
    ]);
    return counts;
  }

  private scheduleFallbackExecution(payload: ProcessFeedbackJobPayload): void {
    const timer = setTimeout(() => {
      try {
        const processor = this.moduleRef?.get(FeedbackProcessor, { strict: false });
        if (!processor) return;
        void processor.processPayload(payload, 1, 1).catch((err) => {
          this.logger.error(
            `Fallback processing failed for feedback ${payload.feedbackId}: ${
              err instanceof Error ? err.message : String(err)
            }`,
          );
        });
      } catch {
        // Ignore when ModuleRef is absent in isolated unit tests
      }
    }, 2500);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  }
}
