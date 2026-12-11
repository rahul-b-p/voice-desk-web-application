import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Repository } from 'typeorm';
import { StorageService } from '../storage/storage.service';
import { CreateFeedbackDto, ListFeedbackQueryDto } from './dto/feedback.dto';
import { Feedback, FeedbackStatus } from './entities/feedback.entity';
import { ProcessingJob, ProcessingJobStatus } from './entities/processing-job.entity';
import { AudioProcessorService } from './services/audio-processor.service';
import { FeedbackQueueService } from './services/feedback-queue.service';

@Injectable()
export class FeedbackService {
  constructor(
    @InjectRepository(Feedback) private readonly feedbackRepo: Repository<Feedback>,
    @InjectRepository(ProcessingJob) private readonly jobsRepo: Repository<ProcessingJob>,
    private readonly audioProcessor: AudioProcessorService,
    private readonly storageService: StorageService,
    private readonly queueService: FeedbackQueueService,
  ) {}

  async submit(
    tenantId: string,
    submitterId: string,
    dto: CreateFeedbackDto,
    audioFile?: Express.Multer.File,
  ): Promise<{ feedback: Feedback; job: ProcessingJob }> {
    const trimmedText = dto.text?.trim() || null;
    if (!trimmedText && !audioFile) {
      throw new BadRequestException('Provide feedback text or an audio file');
    }

    let audioUrl: string | null = null;
    let audioDurationSec: number | null = null;

    if (audioFile) {
      const normalized = await this.audioProcessor.normalizeToWav(audioFile);
      const objectKey = `tenants/${tenantId}/feedback/${randomUUID()}.${normalized.extension}`;
      audioUrl = await this.storageService.uploadBuffer(
        objectKey,
        normalized.buffer,
        normalized.contentType,
      );
      audioDurationSec = normalized.durationSec;
    }

    const feedback = this.feedbackRepo.create({
      tenantId,
      submitterId,
      type: dto.type,
      text: trimmedText,
      audioUrl,
      audioDurationSec,
      categoryId: dto.categoryId ?? null,
      status: FeedbackStatus.QUEUED,
    });
    const savedFeedback = await this.feedbackRepo.save(feedback);
    const job = await this.queueService.enqueueFeedback(savedFeedback.id, tenantId);

    return { feedback: savedFeedback, job };
  }

  async list(tenantId: string, query: ListFeedbackQueryDto) {
    const qb = this.feedbackRepo
      .createQueryBuilder('feedback')
      .where('feedback.tenant_id = :tenantId', { tenantId });

    if (query.type) {
      qb.andWhere('feedback.type = :type', { type: query.type });
    }
    if (query.status) {
      qb.andWhere('feedback.status = :status', { status: query.status });
    }
    if (query.sentiment) {
      qb.andWhere('feedback.sentiment = :sentiment', { sentiment: query.sentiment });
    }

    const [items, total] = await qb
      .orderBy('feedback.created_at', 'DESC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();

    return {
      items,
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async findById(tenantId: string, feedbackId: string): Promise<Feedback> {
    const feedback = await this.feedbackRepo.findOne({
      where: { id: feedbackId, tenantId },
      relations: ['processingJobs'],
    });
    if (!feedback) {
      throw new NotFoundException('Feedback not found');
    }
    return feedback;
  }

  async listFailedJobs(tenantId: string): Promise<ProcessingJob[]> {
    return this.jobsRepo
      .createQueryBuilder('job')
      .innerJoinAndSelect('job.feedback', 'feedback')
      .where('feedback.tenant_id = :tenantId', { tenantId })
      .andWhere('job.status = :status', { status: ProcessingJobStatus.FAILED })
      .orderBy('job.updated_at', 'DESC')
      .getMany();
  }

  async retryFailedFeedback(
    tenantId: string,
    feedbackId: string,
  ): Promise<{ feedbackId: string; job: ProcessingJob }> {
    const feedback = await this.feedbackRepo.findOne({ where: { id: feedbackId, tenantId } });
    if (!feedback) {
      throw new NotFoundException('Feedback not found');
    }

    if (feedback.status !== FeedbackStatus.FAILED) {
      throw new BadRequestException('Only failed feedback submissions can be retried');
    }

    feedback.status = FeedbackStatus.QUEUED;
    await this.feedbackRepo.save(feedback);

    const job = await this.queueService.enqueueFeedback(feedback.id, tenantId);
    return { feedbackId: feedback.id, job };
  }
}
