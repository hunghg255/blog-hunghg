/**
 * Hàng đợi byte cho dữ liệu tới từng mẩu: giữ nguyên các mẩu, chỉ nối khi một lần đọc vắt qua ranh giới.
 * Theo ý tưởng ChainBufferReader và ChainBufferWriter của TDLib (tdutils/td/utils/buffer.h). Viết lại từ đầu.
 */
export class ByteChain {
  private chunks: Uint8Array[] = [];
  /** mẩu đầu tiên còn dùng, và vị trí đang đọc trong mẩu đó */
  private head = 0;
  private offset = 0;
  private size = 0;
  /** số byte đã phải chép, để đo */
  copied = 0;

  get length() {
    return this.size;
  }

  push(chunk: Uint8Array) {
    if (!chunk.length) return;
    this.chunks.push(chunk);
    this.size += chunk.length;
  }

  /** Xem trước, không lấy ra. Trả undefined khi chưa đủ. */
  peek(count: number): Uint8Array | undefined {
    if (count > this.size) return undefined;
    const first = this.chunks[this.head];
    // nằm gọn trong một mẩu: trả về một khung nhìn, không chép byte nào
    if (!count || this.offset + count <= first.length) return first ? first.subarray(this.offset, this.offset + count) : new Uint8Array();
    const out = new Uint8Array(count);
    let filled = 0;
    let offset = this.offset;
    for (let i = this.head; filled < count; i++) {
      const part = this.chunks[i].subarray(offset, offset + count - filled);
      out.set(part, filled);
      filled += part.length;
      offset = 0;
    }
    this.copied += count;
    return out;
  }

  read(count: number) {
    const bytes = this.peek(count);
    if (bytes) this.skip(count);
    return bytes;
  }

  skip(count: number) {
    this.size -= count;
    this.offset += count;
    while (this.head < this.chunks.length && this.offset >= this.chunks[this.head].length) {
      this.offset -= this.chunks[this.head].length;
      this.chunks[this.head++] = EMPTY; // thả mẩu đã đọc xong cho bộ dọn rác
    }
    // dời mảng thưa thôi: shift() ở mỗi mẩu lại thành một vòng chép khác
    if (this.head > 64 && this.head * 2 > this.chunks.length) {
      this.chunks.splice(0, this.head);
      this.head = 0;
    }
  }
}
const EMPTY = new Uint8Array();

/** Tách dòng byte thành các gói | độ dài u32 | nội dung |. */
export class FrameSplitter {
  readonly input = new ByteChain();
  private need = -1;

  *push(chunk: Uint8Array): IterableIterator<Uint8Array> {
    this.input.push(chunk);
    for (;;) {
      if (this.need < 0) {
        const head = this.input.read(4);
        if (!head) return;
        this.need = new DataView(head.buffer, head.byteOffset).getUint32(0);
      }
      // chưa đủ thì chỉ so một phép length, không ghép gì cả
      const body = this.input.read(this.need);
      if (!body) return;
      this.need = -1;
      yield body;
    }
  }
}

/** Cách hay gặp: có mẩu mới là ghép vào một mảng lớn hơn. Để so sánh. */
export class ConcatSplitter {
  private buffer = new Uint8Array();
  copied = 0;

  *push(chunk: Uint8Array): IterableIterator<Uint8Array> {
    const joined = new Uint8Array(this.buffer.length + chunk.length);
    joined.set(this.buffer);
    joined.set(chunk, this.buffer.length);
    this.copied += joined.length;
    this.buffer = joined;
    while (this.buffer.length >= 4) {
      const size = new DataView(this.buffer.buffer, this.buffer.byteOffset).getUint32(0);
      if (this.buffer.length < 4 + size) return;
      yield this.buffer.subarray(4, 4 + size);
      this.buffer = this.buffer.subarray(4 + size);
    }
  }
}
