import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class SttService {
  private readonly logger = new Logger(SttService.name);

  constructor(private readonly configService: ConfigService) {}

  async transcribe(audioBuffer: Buffer, filename = 'audio.wav'): Promise<string> {
    const provider = this.configService.get<string>('STT_PROVIDER', 'mock').toLowerCase();

    if (provider === 'whisper') {
      return this.transcribeWithWhisper(audioBuffer, filename);
    }

    if (provider === 'deepgram') {
      return this.transcribeWithDeepgram(audioBuffer);
    }

    this.logger.debug(`Using mock STT provider for ${filename} (${audioBuffer.length} bytes)`);
    return 'Customer reported a delayed order and billing discrepancy during checkout that needs urgent attention.';
  }

  private async transcribeWithWhisper(audioBuffer: Buffer, filename: string): Promise<string> {
    const apiKey = this.configService.get<string>('OPENAI_API_KEY');
    if (!apiKey) {
      throw new Error('OPENAI_API_KEY is required when STT_PROVIDER=whisper');
    }

    const formData = new FormData();
    const blob = new Blob([new Uint8Array(audioBuffer)], { type: 'audio/wav' });
    formData.append('file', blob, filename);
    formData.append('model', 'whisper-1');

    const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: formData,
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Whisper STT failed (${response.status}): ${errorText}`);
    }

    const data = (await response.json()) as { text?: string };
    if (!data.text) {
      throw new Error('Whisper STT returned empty transcript');
    }
    return data.text.trim();
  }

  private async transcribeWithDeepgram(audioBuffer: Buffer): Promise<string> {
    const apiKey = this.configService.get<string>('DEEPGRAM_API_KEY');
    if (!apiKey) {
      throw new Error('DEEPGRAM_API_KEY is required when STT_PROVIDER=deepgram');
    }

    const response = await fetch(
      'https://api.deepgram.com/v1/listen?model=nova-2&smart_format=true',
      {
        method: 'POST',
        headers: {
          Authorization: `Token ${apiKey}`,
          'Content-Type': 'audio/wav',
        },
        body: new Uint8Array(audioBuffer),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Deepgram STT failed (${response.status}): ${errorText}`);
    }

    const data = (await response.json()) as {
      results?: { channels?: Array<{ alternatives?: Array<{ transcript?: string }> }> };
    };
    const transcript = data.results?.channels?.[0]?.alternatives?.[0]?.transcript?.trim();
    if (!transcript) {
      throw new Error('Deepgram STT returned empty transcript');
    }
    return transcript;
  }
}
