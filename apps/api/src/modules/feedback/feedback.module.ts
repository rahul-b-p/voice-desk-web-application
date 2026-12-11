import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Feedback } from './entities/feedback.entity';
import { ProcessingJob } from './entities/processing-job.entity';
import { FEEDBACK_QUEUE } from './feedback.constants';
import { FeedbackController } from './feedback.controller';
import { FeedbackService } from './feedback.service';
import { AudioProcessorService } from './services/audio-processor.service';
import { FeedbackQueueService } from './services/feedback-queue.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Feedback, ProcessingJob]),
    BullModule.registerQueue({
      name: FEEDBACK_QUEUE,
    }),
  ],
  controllers: [FeedbackController],
  providers: [FeedbackService, AudioProcessorService, FeedbackQueueService],
  exports: [FeedbackService, FeedbackQueueService, TypeOrmModule],
})
export class FeedbackModule {}
