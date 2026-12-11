import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FeedbackSentiment } from '../feedback/entities/feedback.entity';
import { LlmAnalysisResult } from './ai.types';

@Injectable()
export class LlmAnalyzerService {
  private readonly logger = new Logger(LlmAnalyzerService.name);

  constructor(private readonly configService: ConfigService) {}

  async analyze(text: string): Promise<LlmAnalysisResult> {
    const provider = this.configService.get<string>('LLM_PROVIDER', 'mock').toLowerCase();

    if (provider === 'openai') {
      return this.analyzeWithOpenAi(text);
    }

    return this.analyzeWithMock(text);
  }

  private async analyzeWithOpenAi(text: string): Promise<LlmAnalysisResult> {
    const apiKey = this.configService.get<string>('OPENAI_API_KEY');
    if (!apiKey) {
      throw new Error('OPENAI_API_KEY is required when LLM_PROVIDER=openai');
    }

    const model = this.configService.get<string>('LLM_MODEL', 'gpt-4o-mini');

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Analyze the customer/employee feedback and return strictly valid JSON with keys: ' +
              'summary (string, <= 200 chars), category (string, 1-3 words), ' +
              'sentiment ("POSITIVE" | "NEUTRAL" | "NEGATIVE"), urgency (integer 1-5), ' +
              'suggestedOwner (string department or role), keyPhrases (array of 2-5 short strings).',
          },
          { role: 'user', content: text },
        ],
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`OpenAI LLM analysis failed (${response.status}): ${errorText}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = data.choices?.[0]?.message?.content;
    if (!rawContent) {
      throw new Error('OpenAI returned empty analysis response');
    }

    const parsed = JSON.parse(rawContent) as Partial<LlmAnalysisResult>;
    return this.normalizeResult(parsed, text);
  }

  private analyzeWithMock(text: string): LlmAnalysisResult {
    this.logger.debug('Using deterministic mock LLM analyzer');
    const lower = text.toLowerCase();

    let sentiment = FeedbackSentiment.NEUTRAL;
    let urgency = 3;

    if (/(crash|outage|urgent|broken|error|failed|billing|charged|complaint)/.test(lower)) {
      sentiment = FeedbackSentiment.NEGATIVE;
      urgency = /(outage|crash|urgent|charged)/.test(lower) ? 5 : 4;
    } else if (/(great|love|awesome|fast|smooth|thank)/.test(lower)) {
      sentiment = FeedbackSentiment.POSITIVE;
      urgency = 1;
    }

    let category = 'General Support';
    let suggestedOwner = 'Customer Support';
    if (/(billing|invoice|payment|refund|charged)/.test(lower)) {
      category = 'Billing';
      suggestedOwner = 'Finance Operations';
    } else if (/(crash|bug|error|timeout|slow|login)/.test(lower)) {
      category = 'Technical Issue';
      suggestedOwner = 'Engineering';
    } else if (/(delivery|shipping|delayed|order)/.test(lower)) {
      category = 'Fulfillment';
      suggestedOwner = 'Logistics';
    }

    const words = text
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 4);
    const keyPhrases = Array.from(new Set(words.slice(0, 4).map((w) => w.toLowerCase())));

    return {
      summary: text.length > 180 ? `${text.slice(0, 177)}...` : text,
      category,
      sentiment,
      urgency,
      suggestedOwner,
      keyPhrases: keyPhrases.length > 0 ? keyPhrases : ['feedback'],
    };
  }

  private normalizeResult(raw: Partial<LlmAnalysisResult>, fallbackText: string): LlmAnalysisResult {
    const sentiment =
      raw.sentiment && Object.values(FeedbackSentiment).includes(raw.sentiment)
        ? raw.sentiment
        : FeedbackSentiment.NEUTRAL;

    const urgencyNum = Number(raw.urgency ?? 3);
    const urgency = Number.isFinite(urgencyNum)
      ? Math.min(5, Math.max(1, Math.round(urgencyNum)))
      : 3;

    return {
      summary: (raw.summary || fallbackText).slice(0, 240),
      category: (raw.category || 'General Support').slice(0, 100),
      sentiment,
      urgency,
      suggestedOwner: (raw.suggestedOwner || 'Support Team').slice(0, 100),
      keyPhrases: Array.isArray(raw.keyPhrases) ? raw.keyPhrases.slice(0, 6).map(String) : [],
    };
  }
}
