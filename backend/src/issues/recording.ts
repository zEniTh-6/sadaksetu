import { HttpError } from "../errors";

// A little more than the app allows, because the phone stops a bit late.
const TOLERANCE_MS = 5000;
const SHORTEST_MS = 300;
const HEADER_BYTES = 44;
const LOWEST_RATE = 8000;
const HIGHEST_RATE = 48_000;

export interface CheckedRecording {
  content: Buffer;
  durationMs: number;
}

export function maxRecordingBytes(maxSeconds: number): number {
  return ((maxSeconds * 1000 + TOLERANCE_MS) / 1000) * HIGHEST_RATE * 2 + 4096;
}

function refuse(message: string): never {
  throw new HttpError(400, message, "RECORDING_INVALID");
}

// Only plain sound in one channel with 16 bits, which needs no decoder. Nothing
// else of the file is kept, such as the name of the phone.
export function checkRecording(
  file: Buffer,
  maxSeconds: number,
): CheckedRecording {
  const isWav =
    file.toString("latin1", 0, 4) === "RIFF" &&
    file.toString("latin1", 8, 12) === "WAVE";
  const format = isWav ? findPart(file, "fmt ") : undefined;
  const sound = isWav ? findPart(file, "data") : undefined;
  if (!format || format.length < 16 || !sound) {
    return refuse("The recording must be a WAV file.");
  }
  const rate = format.readUInt32LE(4);
  if (
    format.readUInt16LE(0) !== 1 ||
    format.readUInt16LE(2) !== 1 ||
    format.readUInt16LE(14) !== 16 ||
    rate < LOWEST_RATE ||
    rate > HIGHEST_RATE
  ) {
    return refuse("The recording must have one channel with 16 bits.");
  }
  const whole = sound.subarray(0, sound.length - (sound.length % 2));
  const durationMs = Math.round((whole.length / 2 / rate) * 1000);
  if (durationMs < SHORTEST_MS) {
    return refuse("The recording is empty. Record it again.");
  }
  if (durationMs > maxSeconds * 1000 + TOLERANCE_MS) {
    return refuse(`A recording can be at most ${maxSeconds} seconds long.`);
  }
  return {
    content: Buffer.concat([header(whole.length, rate), whole]),
    durationMs,
  };
}

// A phone that stopped early may have left a wrong length in the file.
function findPart(file: Buffer, name: string): Buffer | undefined {
  let start = 12;
  while (start + 8 <= file.length) {
    const length = file.readUInt32LE(start + 4);
    if (file.toString("latin1", start, start + 4) === name) {
      return file.subarray(
        start + 8,
        Math.min(start + 8 + length, file.length),
      );
    }
    start += 8 + length + (length % 2);
  }
  return undefined;
}

function header(length: number, rate: number): Buffer {
  const start = Buffer.alloc(HEADER_BYTES);
  start.write("RIFF", 0);
  start.writeUInt32LE(length + HEADER_BYTES - 8, 4);
  start.write("WAVEfmt ", 8);
  start.writeUInt32LE(16, 16);
  start.writeUInt16LE(1, 20);
  start.writeUInt16LE(1, 22);
  start.writeUInt32LE(rate, 24);
  start.writeUInt32LE(rate * 2, 28);
  start.writeUInt16LE(2, 32);
  start.writeUInt16LE(16, 34);
  start.write("data", 36);
  start.writeUInt32LE(length, 40);
  return start;
}
