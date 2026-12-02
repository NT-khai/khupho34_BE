import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  BadGatewayException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { CreateSpeechDto } from './speech.dto.js';

const workerPath = fileURLToPath(
  new URL('./speech-worker.py', import.meta.url),
);
const timeoutMs = 180_000;
const maxAudioBytes = 32 * 1024 * 1024;

@Injectable()
export class SpeechService {
  private activeRequests = 0;

  async convert(input: CreateSpeechDto, signal: AbortSignal): Promise<Buffer> {
    if (this.activeRequests >= 2) {
      throw new HttpException(
        'Speech conversion is busy.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    this.activeRequests += 1;
    try {
      return await this.runWorker(input, signal);
    } finally {
      this.activeRequests -= 1;
    }
  }

  private runWorker(
    input: CreateSpeechDto,
    signal: AbortSignal,
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const worker = spawn(
        process.env.SPEECH_PYTHON || 'python',
        ['-B', workerPath],
        {
          stdio: ['pipe', 'pipe', 'ignore'],
          windowsHide: true,
        },
      );
      const buffers: Buffer[] = [];
      let size = 0;
      let error: HttpException | undefined;

      const stop = (reason: HttpException) => {
        error ??= reason;
        worker.kill();
      };
      const cancel = () =>
        stop(
          new ServiceUnavailableException('Speech conversion was cancelled.'),
        );
      const timeout = setTimeout(
        () => stop(new GatewayTimeoutException('Speech conversion timed out.')),
        timeoutMs,
      );
      signal.addEventListener('abort', cancel, { once: true });
      if (signal.aborted) cancel();

      worker.stdout.on('data', (chunk: Buffer) => {
        if (error) return;
        size += chunk.length;
        if (size > maxAudioBytes) {
          stop(new BadGatewayException('The generated audio is too large.'));
          return;
        }
        buffers.push(chunk);
      });
      worker.stdin.on('error', () => {
        // The exit status handles a pipe that closed before consuming the request.
      });
      worker.on('error', () => {
        error ??= new ServiceUnavailableException(
          'The speech worker is unavailable.',
        );
      });
      worker.once('close', (code) => {
        clearTimeout(timeout);
        signal.removeEventListener('abort', cancel);
        if (error) {
          reject(error);
        } else if (code === 3) {
          reject(
            new ServiceUnavailableException(
              'The speech worker dependency is missing.',
            ),
          );
        } else if (code !== 0 || !size) {
          reject(
            new BadGatewayException(
              'The voice service did not finish generating audio.',
            ),
          );
        } else {
          resolve(Buffer.concat(buffers, size));
        }
      });
      worker.stdin.end(
        JSON.stringify({
          text: input.text,
          voice: input.voice ?? 'vi-VN-HoaiMyNeural',
          rate: input.rate ?? 10,
          merge: input.merge ?? true,
        }),
        'utf8',
      );
    });
  }
}
