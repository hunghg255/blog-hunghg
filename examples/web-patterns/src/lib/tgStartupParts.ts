/**
 * Ghi lại những mẩu file đã phải đọc để mở được nó, cất thành một bản ghi, lần sau lấy ra một lần.
 * Theo ý tưởng "header" trong Reader của Telegram Desktop (media/streaming/media_streaming_reader.cpp). Viết lại từ đầu.
 */
export interface PartSource {
  size: number;
  /** tải một mẩu qua mạng */
  load(offset: number, length: number): Promise<Uint8Array>;
}

/** Một bản ghi cho mỗi file. IndexedDB hay Cache API đều được. */
export interface PartStore {
  get(key: string): Promise<Map<number, Uint8Array> | undefined>;
  set(key: string, parts: Map<number, Uint8Array>): Promise<void>;
}

const MAX_PARTS = 64;

export class StartupReader {
  private parts = new Map<number, Uint8Array>();
  private recording = true;
  private ready: Promise<void>;
  /** số lần phải ra mạng, để đo */
  requests = 0;

  constructor(
    private key: string,
    private source: PartSource,
    private store: PartStore,
    private partSize = 128 * 1024,
  ) {
    this.ready = store.get(key).then((saved) => {
      if (!saved) return;
      this.parts = saved;
      this.recording = false; // lần trước đã ghi rồi
    });
  }

  async read(offset: number, length: number) {
    await this.ready;
    const out = new Uint8Array(Math.min(length, this.source.size - offset));
    for (let at = offset; at < offset + out.length; ) {
      const start = at - (at % this.partSize);
      const part = await this.part(start);
      const piece = part.subarray(at - start, at - start + offset + out.length - at);
      out.set(piece, at - offset);
      at += piece.length;
    }
    return out;
  }

  private async part(start: number) {
    const known = this.parts.get(start);
    if (known) return known;
    this.requests++;
    const bytes = await this.source.load(start, Math.min(this.partSize, this.source.size - start));
    if (this.recording) {
      // quá nhiều mẩu tức là không còn là "phần mở đầu" nữa: thôi, không cất
      if (this.parts.size < MAX_PARTS) this.parts.set(start, bytes);
      else this.recording = false;
    }
    return bytes;
  }

  /** Gọi khi khung hình đầu tiên đã hiện: từ đây trở đi là phần thân, không ghi nữa. */
  async started() {
    if (!this.recording) return;
    this.recording = false;
    await this.store.set(this.key, new Map(this.parts));
  }
}
