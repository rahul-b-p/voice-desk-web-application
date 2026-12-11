import { FeedbackSentiment } from '../feedback/entities/feedback.entity';

export interface LlmAnalysisResult {
  summary: string;
  category: string;
  sentiment: FeedbackSentiment;
  urgency: number; // 1 to 5
  suggestedOwner: string;
  keyPhrases: string[];
}
