import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiModule } from '../ai/ai.module';
import { TicketsModule } from '../tickets/tickets.module';
import { Feedback } from './entities/feedback.entity';
import { ProcessingJob } from './entities/processing-job.entity';
import { FEEDBACK_QUEUE } from './feedback.constants';
import { FeedbackController } from './feedback.controller';
import { FeedbackService } from './feedback.service';
import { FeedbackProcessor } from './processors/feedback.processor';
import { AudioProcessorService } from './services/audio-processor.service';
import { FeedbackQueueService } from './services/feedback-queue.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Feedback, ProcessingJob]),
    BullModule.registerQueue({
      name: FEEDBACK_QUEUE,
    }),
    AiModule,
    TicketsModule,
  ],
  controllers: [FeedbackController],
  providers: [FeedbackService, AudioProcessorService, FeedbackQueueService, FeedbackProcessor],
  exports: [FeedbackService, FeedbackQueueService, TypeOrmModule],
})
export class FeedbackModule {}
