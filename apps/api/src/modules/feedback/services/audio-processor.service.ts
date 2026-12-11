import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import * as ffmpeg from 'fluent-ffmpeg';
import { promises as fs } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

export const MAX_AUDIO_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_AUDIO_DURATION_SEC = 30 * 60; // 30 minutes

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/webm',
  'video/webm',
]);

export interface NormalizedAudioResult {
  buffer: Buffer;
  durationSec: number;
  contentType: string;
  extension: string;
}

@Injectable()
export class AudioProcessorService {
  validateAudioFile(file: Express.Multer.File): void {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Uploaded audio file is empty');
    }

    if (file.size > MAX_AUDIO_SIZE_BYTES) {
      throw new BadRequestException('Audio file exceeds maximum size of 25 MB');
    }

    if (!ALLOWED_AUDIO_MIME_TYPES.has(file.mimetype.toLowerCase())) {
      throw new BadRequestException(
        `Unsupported audio format (${file.mimetype}). Allowed formats: mp3, wav, m4a, webm`,
      );
    }
  }

  async normalizeToWav(file: Express.Multer.File): Promise<NormalizedAudioResult> {
    this.validateAudioFile(file);

    const workId = randomUUID();
    const inputPath = join(tmpdir(), `vd-in-${workId}`);
    const outputPath = join(tmpdir(), `vd-out-${workId}.wav`);

    await fs.writeFile(inputPath, file.buffer);

    try {
      const durationSec = await this.probeDuration(inputPath);
      if (durationSec <= 0) {
        throw new BadRequestException('Audio file has zero or invalid duration');
      }
      if (durationSec > MAX_AUDIO_DURATION_SEC) {
        throw new BadRequestException('Audio duration exceeds 30 minutes');
      }

      await this.transcodeToStandardWav(inputPath, outputPath);
      const buffer = await fs.readFile(outputPath);

      return {
        buffer,
        durationSec: Number(durationSec.toFixed(2)),
        contentType: 'audio/wav',
        extension: 'wav',
      };
    } finally {
      await Promise.allSettled([fs.unlink(inputPath), fs.unlink(outputPath)]);
    }
  }

  private probeDuration(filePath: string): Promise<number> {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(filePath, (err, metadata) => {
        if (err) {
          reject(new BadRequestException('Unable to read audio metadata'));
          return;
        }
        const duration = Number(metadata?.format?.duration ?? 0);
        resolve(Number.isFinite(duration) ? duration : 0);
      });
    });
  }

  private transcodeToStandardWav(inputPath: string, outputPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      ffmpeg(inputPath)
        .audioChannels(1)
        .audioFrequency(16000)
        .format('wav')
        .on('end', () => resolve())
        .on('error', (err) =>
          reject(new BadRequestException(`Audio conversion failed: ${err.message}`)),
        )
        .save(outputPath);
    });
  }
}
