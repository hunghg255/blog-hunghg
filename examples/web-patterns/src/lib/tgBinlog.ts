/**
 * Nhật ký chỉ ghi nối đuôi, mở lại được dù bị cắt điện giữa lúc ghi. Theo ý tưởng binlog của TDLib
 * (tddb/td/db/binlog). Viết lại từ đầu, định dạng riêng, không đọc được file của Telegram.
 *
 *   mỗi bản ghi: | độ dài u32 | id u32 | loại u8 | cờ u8 | dữ liệu… | crc32 u32 |
 */
export interface Disk {
  read(): Uint8Array;
  append(bytes: Uint8Array): void;
  truncate(size: number): void;
  /** thay toàn bộ nội dung trong một bước: ghi file mới, rồi đổi tên đè lên file cũ */
  replace(bytes: Uint8Array): void;
}

const HEADER = 10;
const TAIL = 4;
const Type = { Put: 1, Erase: 2 } as const;
const MORE = 1; // cờ: còn bản ghi khác thuộc cùng giao dịch

const table = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
export function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (const byte of bytes) c = table[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

interface Change {
  id: number;
  /** undefined là xoá */
  value?: string;
}

function encode({ id, value }: Change, more: boolean) {
  const data = new TextEncoder().encode(value ?? '');
  const bytes = new Uint8Array(HEADER + data.length + TAIL);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, bytes.length);
  view.setUint32(4, id);
  view.setUint8(8, value === undefined ? Type.Erase : Type.Put);
  view.setUint8(9, more ? MORE : 0);
  bytes.set(data, HEADER);
  view.setUint32(bytes.length - TAIL, crc32(bytes.subarray(0, bytes.length - TAIL)));
  return bytes;
}

const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

export class Binlog {
  private live = new Map<number, string>();
  private fileSize = 0;
  private liveSize = 0;
  private disk: Disk;
  /** số byte đuôi hỏng đã bỏ khi mở, và số lần viết lại file */
  readonly stats = { droppedBytes: 0, rewrites: 0 };

  constructor(disk: Disk) {
    this.disk = disk;
    this.load();
  }

  get(id: number) {
    return this.live.get(id);
  }
  entries() {
    return [...this.live];
  }
  get size() {
    return { file: this.fileSize, live: this.liveSize };
  }

  /** Cả nhóm được ghi, hoặc không gì cả. */
  write(changes: Change[]) {
    const bytes = concat(changes.map((change, i) => encode(change, i < changes.length - 1)));
    this.disk.append(bytes);
    this.fileSize += bytes.length;
    for (const change of changes) this.apply(change);
    this.compactIfWasteful();
  }

  private apply({ id, value }: Change) {
    const old = this.live.get(id);
    if (old !== undefined) this.liveSize -= encode({ id, value: old }, false).length;
    if (value === undefined) this.live.delete(id);
    else {
      this.live.set(id, value);
      this.liveSize += encode({ id, value }, false).length;
    }
  }

  private load() {
    const bytes = this.disk.read();
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    let offset = 0;
    let committed = 0;
    let pending: Change[] = [];
    while (offset + HEADER + TAIL <= bytes.length) {
      const size = view.getUint32(offset);
      // độ dài vô lý, hoặc bản ghi chưa ghi hết
      if (size < HEADER + TAIL || offset + size > bytes.length) break;
      const body = bytes.subarray(offset, offset + size - TAIL);
      if (crc32(body) !== view.getUint32(offset + size - TAIL)) break;
      const value = body[8] === Type.Erase ? undefined : new TextDecoder().decode(body.subarray(HEADER));
      pending.push({ id: view.getUint32(offset + 4), value });
      offset += size;
      if (body[9] & MORE) continue;
      // tới đây mới là hết một giao dịch: áp dụng cả nhóm và dời mốc an toàn
      for (const change of pending) this.apply(change);
      pending = [];
      committed = offset;
    }
    this.fileSize = committed;
    this.stats.droppedBytes = bytes.length - committed;
    // phải cắt thật: ghi nối sau một đuôi hỏng thì lần mở sau không đọc tới được phần mới
    if (this.stats.droppedBytes) this.disk.truncate(committed);
  }

  private compactIfWasteful() {
    // file càng lớn thì càng sớm dọn: file nhỏ phí vài lần cũng chẳng sao, file lớn thì không
    const wasteful = (minSize: number, rate: number) => this.fileSize > minSize && this.fileSize / rate > this.liveSize;
    if (!(wasteful(2_000, 5) || wasteful(4_000, 4) || wasteful(12_000, 3) || wasteful(20_000, 2))) return;
    const bytes = concat([...this.live].map(([id, value]) => encode({ id, value }, false)));
    this.disk.replace(bytes);
    this.fileSize = bytes.length;
    this.stats.rewrites++;
  }
}
