import { Module } from '@nestjs/common';
import { LlmAnalyzerService } from './llm-analyzer.service';
import { SttService } from './stt.service';

@Module({
  providers: [SttService, LlmAnalyzerService],
  exports: [SttService, LlmAnalyzerService],
})
export class AiModule {}
