import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Job } from 'bullmq';
import { Repository } from 'typeorm';
import { LlmAnalyzerService } from '../../ai/llm-analyzer.service';
import { SttService } from '../../ai/stt.service';
import { NotificationEventType } from '../../notifications/entities/notification.entity';
import { NotificationsService } from '../../notifications/notifications.service';
import { StorageService } from '../../storage/storage.service';
import { AutoTicketService } from '../../tickets/services/auto-ticket.service';
import { Feedback, FeedbackStatus } from '../entities/feedback.entity';
import { ProcessingJob, ProcessingJobStatus } from '../entities/processing-job.entity';
import { FEEDBACK_QUEUE, ProcessFeedbackJobPayload } from '../feedback.constants';

@Processor(FEEDBACK_QUEUE)
export class FeedbackProcessor extends WorkerHost {
  private readonly logger = new Logger(FeedbackProcessor.name);

  constructor(
    @InjectRepository(Feedback) private readonly feedbackRepo: Repository<Feedback>,
    @InjectRepository(ProcessingJob) private readonly jobsRepo: Repository<ProcessingJob>,
    private readonly storageService: StorageService,
    private readonly sttService: SttService,
    private readonly llmAnalyzer: LlmAnalyzerService,
    private readonly autoTicketService: AutoTicketService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {
    super();
  }

  async process(job: Job<ProcessFeedbackJobPayload>): Promise<{ ticketId: string } | { skipped: true }> {
    return this.processPayload(
      job.data,
      job.attemptsMade + 1,
      job.opts.attempts ?? 3,
    );
  }

  async processPayload(
    payload: ProcessFeedbackJobPayload,
    attempt = 1,
    maxAttempts = 3,
  ): Promise<{ ticketId: string } | { skipped: true }> {
    const { feedbackId, tenantId, processingJobId } = payload;
    const processingJob = await this.jobsRepo.findOne({ where: { id: processingJobId } });
    const feedback = await this.feedbackRepo.findOne({ where: { id: feedbackId, tenantId } });

    if (!feedback) {
      throw new Error(`Feedback ${feedbackId} not found for tenant ${tenantId}`);
    }

    // Idempotency guard: skip if already picked up or completed by another worker/fallback
    if (feedback.status !== FeedbackStatus.QUEUED) {
      return { skipped: true };
    }

    try {
      let inputForAnalysis = feedback.text ?? '';

      if (feedback.audioUrl && !feedback.transcript) {
        await this.updateStatus(
          feedback,
          processingJob,
          FeedbackStatus.TRANSCRIBING,
          ProcessingJobStatus.TRANSCRIBING,
        );
        const key = this.storageService.extractKeyFromUrl(feedback.audioUrl);
        const audioBuffer = await this.storageService.getObjectBuffer(key);
        const transcript = await this.sttService.transcribe(audioBuffer, `${feedback.id}.wav`);
        feedback.transcript = transcript;
        await this.feedbackRepo.save(feedback);
        inputForAnalysis = transcript;
      } else if (feedback.transcript) {
        inputForAnalysis = feedback.transcript;
      }

      await this.updateStatus(
        feedback,
        processingJob,
        FeedbackStatus.ANALYZING,
        ProcessingJobStatus.ANALYZING,
      );

      const analysis = await this.llmAnalyzer.analyze(inputForAnalysis);
      feedback.summary = analysis.summary;
      feedback.sentiment = analysis.sentiment;
      feedback.urgency = analysis.urgency;
      feedback.keyPhrases = analysis.keyPhrases;

      const { ticket, category } = await this.autoTicketService.createFromFeedback(feedback, analysis);
      feedback.categoryId = category.id;
      feedback.status = FeedbackStatus.PROCESSED;
      await this.feedbackRepo.save(feedback);

      if (processingJob) {
        processingJob.status = ProcessingJobStatus.COMPLETED;
        processingJob.attempts = attempt;
        processingJob.error = null;
        await this.jobsRepo.save(processingJob);
      }

      await this.notificationsService?.notify({
        tenantId: feedback.tenantId,
        userId: feedback.submitterId,
        type: NotificationEventType.FEEDBACK_PROCESSED,
        payload: {
          feedbackId: feedback.id,
          ticketId: ticket.id,
          sentiment: feedback.sentiment,
          urgency: feedback.urgency,
        },
      });

      this.logger.log(`Processed feedback ${feedback.id} -> ticket ${ticket.id}`);
      return { ticketId: ticket.id };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const isFinalAttempt = attempt >= maxAttempts;

      if (processingJob) {
        processingJob.attempts = attempt;
        processingJob.error = message;
        if (isFinalAttempt) {
          processingJob.status = ProcessingJobStatus.FAILED;
        }
        await this.jobsRepo.save(processingJob);
      }

      if (isFinalAttempt) {
        feedback.status = FeedbackStatus.FAILED;
        await this.feedbackRepo.save(feedback);
      }

      this.logger.error(
        `Feedback job ${feedbackId} failed (attempt ${attempt}): ${message}`,
      );
      throw err;
    }
  }

  private async updateStatus(
    feedback: Feedback,
    processingJob: ProcessingJob | null,
    feedbackStatus: FeedbackStatus,
    jobStatus: ProcessingJobStatus,
  ): Promise<void> {
    feedback.status = feedbackStatus;
    await this.feedbackRepo.save(feedback);

    if (processingJob) {
      processingJob.status = jobStatus;
      await this.jobsRepo.save(processingJob);
    }
  }
}
