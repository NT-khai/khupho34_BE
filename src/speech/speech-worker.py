import asyncio
import io
import json
import re
import sys
from zipfile import ZipFile


MAX_PART_CHARS = 5000
MAX_AUDIO_BYTES = 32 * 1024 * 1024
SENTENCE_BREAK = re.compile(r"(?<=[.!?…])\s+|\n+")
WORD_BREAK = re.compile(r"\s+")


def split_text(text, max_chars=MAX_PART_CHARS):
    text = text.strip()
    while len(text) > max_chars:
        window = text[:max_chars + 1]
        boundary = max((match.start() for match in SENTENCE_BREAK.finditer(window)), default=0)
        if boundary < max_chars // 2:
            boundary = max((match.start() for match in WORD_BREAK.finditer(window)), default=max_chars)
        boundary = boundary or max_chars
        yield text[:boundary].rstrip()
        text = text[boundary:].lstrip()
    if text:
        yield text


async def synthesize(engine, request, output):
    rate = f"{request['rate']:+d}%"
    size = 0
    archive = None if request["merge"] else ZipFile(output, "w")
    try:
        for index, text in enumerate(split_text(request["text"]), start=1):
            voice = engine.Communicate(text, request["voice"], rate=rate)
            part = output if archive is None else archive.open(f"part_{index:03d}.mp3", "w")
            part_bytes = 0
            try:
                async for chunk in voice.stream():
                    if chunk["type"] == "audio":
                        data = chunk["data"]
                        size += len(data)
                        part_bytes += len(data)
                        if size > MAX_AUDIO_BYTES:
                            raise ValueError("Audio output exceeds the memory limit.")
                        part.write(data)
                if not part_bytes:
                    raise ValueError("The voice service returned an empty audio segment.")
            finally:
                if archive is not None:
                    part.close()
    finally:
        if archive is not None:
            archive.close()
    if not size:
        raise ValueError("The voice service returned no audio.")


def main():
    try:
        import edge_tts
    except ImportError:
        return 3

    request = json.load(sys.stdin.buffer)
    output = io.BytesIO()
    asyncio.run(synthesize(edge_tts, request, output))
    sys.stdout.buffer.write(output.getbuffer())
    return 0


if __name__ == "__main__":
    sys.exit(main())
