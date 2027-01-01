/**
 * Link tải file hết hạn thì xin lại bằng cách hỏi nơi đã từng thấy file đó. Theo ý tưởng FileReferenceManager
 * của TDLib (td/telegram/FileReferenceManager.cpp). Viết lại từ đầu.
 */
/** Một nơi có thể xin lại link: tin nhắn, hồ sơ, bộ sticker đã lưu… `refetch` trả link mới, hoặc undefined nếu file không còn ở đó. */
export interface Source {
  name: string;
  refetch(fileId: string): Promise<string | undefined>;
}

export class ExpiredError extends Error {}

interface Entry {
  url?: string;
  sources: Source[];
  repairing?: Promise<string>;
  repairedAt: number;
}

export class FileReferences {
  private files = new Map<string, Entry>();
  private now: () => number;
  private cooldownMs: number;

  constructor(now: () => number = () => performance.now(), cooldownMs = 60_000) {
    this.now = now;
    this.cooldownMs = cooldownMs;
  }

  /** Gọi mỗi khi dữ liệu từ server có nhắc tới file: nhớ cả link lẫn NƠI đã thấy. */
  seen(fileId: string, url: string, source: Source) {
    const entry = this.entry(fileId);
    entry.url = url;
    if (!entry.sources.some((known) => known.name === source.name)) entry.sources.push(source);
  }

  forgetSource(fileId: string, name: string) {
    const entry = this.entry(fileId);
    entry.sources = entry.sources.filter((source) => source.name !== name);
  }

  /** Tải; link hết hạn thì sửa link rồi thử lại đúng một lần. */
  async use<T>(fileId: string, download: (url: string) => Promise<T>): Promise<T> {
    const url = this.entry(fileId).url ?? (await this.repair(fileId));
    try {
      return await download(url);
    } catch (error) {
      if (!(error instanceof ExpiredError)) throw error;
    }
    // trong lúc mình tải, người khác có thể đã sửa xong: dùng luôn link đó
    const current = this.entry(fileId).url;
    return download(current && current !== url ? current : await this.repair(fileId));
  }

  /** Nhiều người cùng cần một file thì chung một lần sửa. */
  repair(fileId: string) {
    const entry = this.entry(fileId);
    entry.repairing ??= this.tryEachSource(fileId, entry).finally(() => (entry.repairing = undefined));
    return entry.repairing;
  }

  private async tryEachSource(fileId: string, entry: Entry) {
    // vừa sửa xong mà link lại hỏng: lỗi nằm ở chỗ khác, hỏi tiếp chỉ thành vòng lặp
    if (this.now() - entry.repairedAt < this.cooldownMs) throw new Error('Vừa sửa xong, không thử lại ngay');
    if (!entry.sources.length) throw new Error('Không biết hỏi ở đâu');
    for (const source of [...entry.sources]) {
      const url = await source.refetch(fileId).catch(() => undefined);
      if (!url) continue;
      entry.url = url;
      entry.repairedAt = this.now();
      return url;
    }
    throw new Error('Không nơi nào còn file này');
  }

  private entry(fileId: string) {
    let entry = this.files.get(fileId);
    if (!entry) this.files.set(fileId, (entry = { sources: [], repairedAt: -Infinity }));
    return entry;
  }
}
