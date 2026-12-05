import { PassThrough, Readable } from 'node:stream';
import { unzipSync } from 'fflate';
import { vi } from 'vitest';
import { SpeechService } from './speech.service.js';

const { setMetadata, toStream, close } = vi.hoisted(() => ({
  setMetadata: vi.fn(),
  toStream: vi.fn(),
  close: vi.fn(),
}));

vi.mock('msedge-tts', () => ({
  MsEdgeTTS: class {
    setMetadata = setMetadata;
    toStream = toStream;
    close = close;
  },
  OUTPUT_FORMAT: {
    AUDIO_24KHZ_48KBITRATE_MONO_MP3: 'audio-24khz-48kbitrate-mono-mp3',
  },
}));

describe('SpeechService', () => {
  const audio = Buffer.from([0xff, 0xf3, 0x84, 0xc4]);

  beforeEach(() => {
    vi.clearAllMocks();
    setMetadata.mockResolvedValue(undefined);
    toStream.mockImplementation(() => ({
      audioStream: Readable.from([audio]),
    }));
  });

  it('escapes text for the provider and returns MP3 bytes with the selected voice and rate', async () => {
    const result = await new SpeechService().convert(
      { text: 'A < B & C > D', voice: 'vi-VN-NamMinhNeural', rate: -5 },
      new AbortController().signal,
    );

    expect(result).toEqual(audio);
    expect(setMetadata).toHaveBeenCalledWith(
      'vi-VN-NamMinhNeural',
      'audio-24khz-48kbitrate-mono-mp3',
    );
    expect(toStream).toHaveBeenCalledWith('A &lt; B &amp; C &gt; D', {
      rate: '-5%',
    });
    expect(close).toHaveBeenCalledOnce();
  });

  it('splits large UTF-8 input within the provider limit and packages numbered parts in memory', async () => {
    const text = 'phố & '.repeat(900).trim();
    const result = await new SpeechService().convert(
      { text, merge: false },
      new AbortController().signal,
    );

    const files = unzipSync(result);
    expect(Object.keys(files)).toEqual([
      'part_001.mp3',
      'part_002.mp3',
      'part_003.mp3',
    ]);
    expect(
      Object.values(files).every((part) => Buffer.from(part).equals(audio)),
    ).toBe(true);
    const inputs = toStream.mock.calls.map(([input]: [string]) => input);
    expect(inputs.every((input) => Buffer.byteLength(input) <= 4_000)).toBe(
      true,
    );
    expect(inputs.join(' ').replaceAll('&amp;', '&')).toBe(text);
  });

  it('queues a second request without opening overlapping Edge connections', async () => {
    const speech = new SpeechService();
    const { signal } = new AbortController();
    const stream = new PassThrough();
    toStream.mockReturnValueOnce({ audioStream: stream });

    const first = speech.convert({ text: 'First' }, signal);
    const second = speech.convert({ text: 'Second' }, signal);
    await expect(
      speech.convert({ text: 'Third' }, signal),
    ).rejects.toMatchObject({ status: 429 });
    expect(setMetadata).toHaveBeenCalledOnce();

    stream.end(audio);
    await expect(Promise.all([first, second])).resolves.toEqual([audio, audio]);
    expect(setMetadata).toHaveBeenCalledTimes(2);
  });

  it('retries a dropped upstream connection before returning the file', async () => {
    setMetadata.mockRejectedValueOnce(new Error('Connection closed'));

    await expect(
      new SpeechService().convert(
        { text: 'Xin chào' },
        new AbortController().signal,
      ),
    ).resolves.toEqual(audio);
    expect(setMetadata).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenCalledTimes(2);
  });
});
