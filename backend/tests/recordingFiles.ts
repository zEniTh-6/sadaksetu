export function createRecording({
  seconds = 1,
  rate = 16_000,
  channels = 1,
  extra = "",
}): Buffer {
  const part = (name: string, content: Buffer) => {
    const start = Buffer.alloc(8);
    start.write(name);
    start.writeUInt32LE(content.length, 4);
    return Buffer.concat([start, content, Buffer.alloc(content.length % 2)]);
  };
  const format = Buffer.alloc(16);
  format.writeUInt16LE(1, 0);
  format.writeUInt16LE(channels, 2);
  format.writeUInt32LE(rate, 4);
  format.writeUInt32LE(rate * channels * 2, 8);
  format.writeUInt16LE(channels * 2, 12);
  format.writeUInt16LE(16, 14);
  const parts = Buffer.concat([
    Buffer.from("WAVE"),
    part("fmt ", format),
    ...(extra ? [part("LIST", Buffer.from(extra))] : []),
    part("data", Buffer.alloc(seconds * rate * channels * 2, 7)),
  ]);
  return part("RIFF", parts);
}
