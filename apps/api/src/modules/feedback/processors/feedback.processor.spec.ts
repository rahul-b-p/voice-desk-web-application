import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Job } from 'bullmq';
import { LlmAnalyzerService } from '../../ai/llm-analyzer.service';
import { SttService } from '../../ai/stt.service';
import { StorageService } from '../../storage/storage.service';
import { AutoTicketService } from '../../tickets/services/auto-ticket.service';
import { Feedback, FeedbackSentiment, FeedbackStatus } from '../entities/feedback.entity';
import { ProcessingJob, ProcessingJobStatus } from '../entities/processing-job.entity';
import { ProcessFeedbackJobPayload } from '../feedback.constants';
import { FeedbackProcessor } from './feedback.processor';

describe('FeedbackProcessor', () => {
  let processor: FeedbackProcessor;

  const feedbackRepo = {
    findOne: jest.fn(),
    save: jest.fn(async (entity) => entity),
  };
  const jobsRepo = {
    findOne: jest.fn(),
    save: jest.fn(async (entity) => entity),
  };
  const storageService = {
    extractKeyFromUrl: jest.fn(() => 'tenants/t1/feedback/a.wav'),
    getObjectBuffer: jest.fn(async () => Buffer.from('wav')),
  };
  const sttService = {
    transcribe: jest.fn(async () => 'Billing page charged twice'),
  };
  const llmAnalyzer = {
    analyze: jest.fn(async () => ({
      summary: 'Duplicate billing charge',
      category: 'Billing',
      sentiment: FeedbackSentiment.NEGATIVE,
      urgency: 5,
      suggestedOwner: 'Finance Operations',
      keyPhrases: ['billing', 'duplicate'],
    })),
  };
  const autoTicketService = {
    createFromFeedback: jest.fn(async () => ({
      ticket: { id: 'ticket-1' },
      category: { id: 'cat-1' },
    })),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        FeedbackProcessor,
        { provide: getRepositoryToken(Feedback), useValue: feedbackRepo },
        { provide: getRepositoryToken(ProcessingJob), useValue: jobsRepo },
        { provide: StorageService, useValue: storageService },
        { provide: SttService, useValue: sttService },
        { provide: LlmAnalyzerService, useValue: llmAnalyzer },
        { provide: AutoTicketService, useValue: autoTicketService },
      ],
    }).compile();

    processor = module.get(FeedbackProcessor);
  });

  it('transcribes audio, analyzes transcript, and auto-creates ticket', async () => {
    const feedback = {
      id: 'fb-1',
      tenantId: 't1',
      submitterId: 'u1',
      audioUrl: 'http://localhost:9000/voicedesk-audio/tenants/t1/feedback/a.wav',
      transcript: null,
      text: null,
      status: FeedbackStatus.QUEUED,
    };
    const jobRecord = { id: 'pj-1', status: ProcessingJobStatus.QUEUED, attempts: 0, error: null };

    feedbackRepo.findOne.mockResolvedValue(feedback);
    jobsRepo.findOne.mockResolvedValue(jobRecord);

    const bullJob = {
      data: { feedbackId: 'fb-1', tenantId: 't1', processingJobId: 'pj-1' },
      attemptsMade: 0,
      opts: { attempts: 3 },
    } as Job<ProcessFeedbackJobPayload>;

    const result = await processor.process(bullJob);

    expect(result).toEqual({ ticketId: 'ticket-1' });
    expect(sttService.transcribe).toHaveBeenCalled();
    expect(llmAnalyzer.analyze).toHaveBeenCalledWith('Billing page charged twice');
    expect(feedback.status).toBe(FeedbackStatus.PROCESSED);
    expect(jobRecord.status).toBe(ProcessingJobStatus.COMPLETED);
  });
});
