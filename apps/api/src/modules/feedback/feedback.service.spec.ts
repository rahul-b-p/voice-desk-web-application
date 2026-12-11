import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { StorageService } from '../storage/storage.service';
import { Feedback, FeedbackStatus, FeedbackType } from './entities/feedback.entity';
import { ProcessingJob } from './entities/processing-job.entity';
import { FeedbackService } from './feedback.service';
import { AudioProcessorService } from './services/audio-processor.service';
import { FeedbackQueueService } from './services/feedback-queue.service';

describe('FeedbackService', () => {
  let service: FeedbackService;

  const feedbackRepo = {
    create: jest.fn((data) => ({ id: 'fb-1', ...data })),
    save: jest.fn(async (entity) => entity),
    findOne: jest.fn(),
  };
  const jobsRepo = { createQueryBuilder: jest.fn() };
  const audioProcessor = { normalizeToWav: jest.fn() };
  const storageService = { uploadBuffer: jest.fn() };
  const queueService = { enqueueFeedback: jest.fn(async () => ({ id: 'job-1', status: 'QUEUED' })) };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        FeedbackService,
        { provide: getRepositoryToken(Feedback), useValue: feedbackRepo },
        { provide: getRepositoryToken(ProcessingJob), useValue: jobsRepo },
        { provide: AudioProcessorService, useValue: audioProcessor },
        { provide: StorageService, useValue: storageService },
        { provide: FeedbackQueueService, useValue: queueService },
      ],
    }).compile();

    service = module.get(FeedbackService);
  });

  it('rejects submission with neither text nor audio', async () => {
    await expect(
      service.submit('tenant-1', 'user-1', { type: FeedbackType.SUGGESTION }),
    ).rejects.toThrow(BadRequestException);
  });

  it('submits text feedback and enqueues processing job', async () => {
    const result = await service.submit('tenant-1', 'user-1', {
      type: FeedbackType.CUSTOMER_COMPLAINT,
      text: 'App crashes on export',
    });

    expect(result.feedback.status).toBe(FeedbackStatus.QUEUED);
    expect(queueService.enqueueFeedback).toHaveBeenCalledWith('fb-1', 'tenant-1');
  });

  it('normalizes audio, uploads to storage, and enqueues job', async () => {
    audioProcessor.normalizeToWav.mockResolvedValue({
      buffer: Buffer.from('wav-bytes'),
      durationSec: 12.5,
      contentType: 'audio/wav',
      extension: 'wav',
    });
    storageService.uploadBuffer.mockResolvedValue('http://localhost:9000/voicedesk-audio/test.wav');

    const fakeFile = {
      buffer: Buffer.from('mp3-bytes'),
      mimetype: 'audio/mpeg',
      size: 1024,
    } as Express.Multer.File;

    const result = await service.submit(
      'tenant-1',
      'user-1',
      { type: FeedbackType.CUSTOMER_FEEDBACK },
      fakeFile,
    );

    expect(audioProcessor.normalizeToWav).toHaveBeenCalledWith(fakeFile);
    expect(storageService.uploadBuffer).toHaveBeenCalled();
    expect(result.feedback.audioDurationSec).toBe(12.5);
  });

  it('throws NotFoundException when retrying missing feedback', async () => {
    feedbackRepo.findOne.mockResolvedValue(null);
    await expect(service.retryFailedFeedback('tenant-1', 'fb-missing')).rejects.toThrow(
      NotFoundException,
    );
  });
});
