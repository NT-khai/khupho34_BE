import { setTimeout as delay } from 'node:timers/promises';
import {
  BadGatewayException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { zipSync } from 'fflate';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import type { CreateSpeechDto } from './speech.dto.js';

const timeoutMs = 180_000;
const maxAudioBytes = 32 * 1024 * 1024;
const maxPartBytes = 4_000;
const xmlEntities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
};

function* splitForSpeech(text: string): Generator<string> {
  let remaining = text.trim();
  while (remaining) {
    let bytes = 0;
    let end = 0;
    let wordEnd = 0;
    for (const character of remaining) {
      bytes += Buffer.byteLength(xmlEntities[character] ?? character);
      if (bytes > maxPartBytes) break;
      end += character.length;
      if (/\s/u.test(character)) wordEnd = end;
    }

    if (end < remaining.length && wordEnd > end / 2) end = wordEnd;
    yield remaining
      .slice(0, end)
      .trimEnd()
      .replace(/[&<>]/g, (character) => xmlEntities[character]);
    remaining = remaining.slice(end).trimStart();
  }
}

@Injectable()
export class SpeechService {
  private activeRequests = 0;
  private pendingSynthesis = Promise.resolve();

  async convert(input: CreateSpeechDto, signal: AbortSignal): Promise<Buffer> {
    if (this.activeRequests >= 2) {
      throw new HttpException(
        'Speech conversion is busy.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    this.activeRequests += 1;
    const deadline = AbortSignal.timeout(timeoutMs);
    // Edge can drop one of two simultaneous connections. Process requests in order.
    const result = this.pendingSynthesis.then(async () => {
      try {
        return await this.synthesize(input, signal, deadline);
      } catch (error) {
        if (
          !(error instanceof BadGatewayException) ||
          !error.cause ||
          signal.aborted ||
          deadline.aborted
        ) {
          throw error;
        }
        // Retry a failed upstream connection once before returning a download.
        await delay(250);
        return this.synthesize(input, signal, deadline);
      }
    });
    this.pendingSynthesis = result.then(
      () => undefined,
      () => undefined,
    );
    try {
      return await result;
    } finally {
      this.activeRequests -= 1;
    }
  }

  private async synthesize(
    input: CreateSpeechDto,
    signal: AbortSignal,
    deadline: AbortSignal,
  ): Promise<Buffer> {
    const conversionSignal = AbortSignal.any([signal, deadline]);
    const tts = new MsEdgeTTS({ synthesisTimeoutMs: 0 });
    const onAbort = () => tts.close();

    conversionSignal.addEventListener('abort', onAbort, { once: true });
    try {
      conversionSignal.throwIfAborted();
      await tts.setMetadata(
        input.voice ?? 'vi-VN-HoaiMyNeural',
        OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3,
      );
      const rate = input.rate ?? 10;
      const ratePercent = `${rate < 0 ? '' : '+'}${rate}%`;
      const parts: Buffer[] = [];
      let totalBytes = 0;

      for (const text of splitForSpeech(input.text)) {
        conversionSignal.throwIfAborted();
        const { audioStream } = tts.toStream(text, { rate: ratePercent });
        const chunks: Buffer[] = [];
        let partBytes = 0;
        for await (const chunk of audioStream as AsyncIterable<Buffer>) {
          conversionSignal.throwIfAborted();
          totalBytes += chunk.length;
          if (totalBytes > maxAudioBytes) {
            throw new BadGatewayException('The generated audio is too large.');
          }
          partBytes += chunk.length;
          chunks.push(chunk);
        }
        conversionSignal.throwIfAborted();
        if (!partBytes)
          throw new BadGatewayException('The voice service returned no audio.');
        parts.push(Buffer.concat(chunks, partBytes));
      }

      if (!parts.length)
        throw new BadGatewayException('The voice service returned no audio.');
      if (input.merge !== false) return Buffer.concat(parts, totalBytes);

      const files = Object.fromEntries(
        parts.map((part, index) => [
          `part_${String(index + 1).padStart(3, '0')}.mp3`,
          part,
        ]),
      );
      const archive = zipSync(files, { level: 0 });
      if (archive.byteLength > maxAudioBytes) {
        throw new BadGatewayException('The generated audio is too large.');
      }
      return Buffer.from(
        archive.buffer,
        archive.byteOffset,
        archive.byteLength,
      );
    } catch (error) {
      if (signal.aborted)
        throw new ServiceUnavailableException(
          'Speech conversion was cancelled.',
        );
      if (deadline.aborted)
        throw new GatewayTimeoutException('Speech conversion timed out.');
      if (error instanceof HttpException) throw error;
      throw new BadGatewayException(
        'The voice service did not finish generating audio.',
        { cause: error },
      );
    } finally {
      conversionSignal.removeEventListener('abort', onAbort);
      tts.close();
    }
  }
}
