/**
 * Bản ghi nhị phân đọc được từng trường mà không phải dựng cả object. Theo ý tưởng PostboxDecoder của
 * Telegram iOS. Viết lại từ đầu, định dạng riêng.
 *
 *   mỗi trường: | dài tên u8 | tên | kiểu u8 | giá trị |
 *   chuỗi và bản ghi con có độ dài u32 đứng trước, nên bỏ qua chúng là một phép cộng
 */
const Type = { Number: 0, Bool: 1, String: 2, Record: 3, List: 4 } as const;

export type Value = number | boolean | string | Fields | Fields[];
export interface Fields {
  [name: string]: Value;
}

const utf8 = new TextEncoder();
const text = new TextDecoder();

/** Ghi vào một vùng nhớ dùng lại, tự nới khi thiếu. */
class Writer {
  bytes = new Uint8Array(1024);
  view = new DataView(this.bytes.buffer);
  length = 0;

  reserve(size: number) {
    if (this.length + size > this.bytes.length) {
      const bigger = new Uint8Array(Math.max(this.bytes.length * 2, this.length + size));
      bigger.set(this.bytes);
      this.bytes = bigger;
      this.view = new DataView(bigger.buffer);
    }
    const at = this.length;
    this.length += size;
    return at;
  }
  string(value: string) {
    const at = this.reserve(4 + value.length * 3);
    const { written } = utf8.encodeInto(value, this.bytes.subarray(at + 4));
    this.view.setUint32(at, written);
    this.length = at + 4 + written;
  }
  record(fields: Fields) {
    const at = this.reserve(4);
    for (const [name, value] of Object.entries(fields)) this.field(name, value);
    this.view.setUint32(at, this.length - at - 4);
  }
  field(name: string, value: Value) {
    const head = this.reserve(name.length + 2);
    this.bytes[head] = name.length; // tên trường là ASCII ngắn
    utf8.encodeInto(name, this.bytes.subarray(head + 1));
    const put = (type: number) => (this.bytes[head + 1 + name.length] = type);
    if (typeof value === 'number') {
      put(Type.Number);
      this.view.setFloat64(this.reserve(8), value);
    } else if (typeof value === 'boolean') {
      put(Type.Bool);
      this.bytes[this.reserve(1)] = value ? 1 : 0;
    } else if (typeof value === 'string') {
      put(Type.String);
      this.string(value);
    } else if (Array.isArray(value)) {
      put(Type.List);
      const at = this.reserve(4);
      for (const item of value) this.record(item);
      this.view.setUint32(at, this.length - at - 4);
    } else {
      put(Type.Record);
      this.record(value);
    }
  }
}

export function encodeRecord(fields: Fields) {
  const writer = new Writer();
  for (const [name, value] of Object.entries(fields)) writer.field(name, value);
  return writer.bytes.slice(0, writer.length);
}

/** Tên trường đã đổi sẵn ra byte, khai báo một lần ngoài vòng lặp. */
export const fieldName = (name: string) => utf8.encode(name);

export class RecordReader {
  private bytes!: Uint8Array;
  private view!: DataView;
  private start = 0;
  private end = 0;
  /** đọc tiếp từ chỗ trường vừa tìm thấy: hỏi đúng thứ tự ghi thì cả bản ghi chỉ bị quét một lượt */
  private cursor = 0;

  open(bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    this.bytes = bytes;
    this.start = this.cursor = 0;
    this.end = bytes.length;
    return this;
  }

  number(name: Uint8Array, otherwise = 0) {
    const at = this.find(name, Type.Number);
    return at < 0 ? otherwise : this.view.getFloat64(at);
  }
  bool(name: Uint8Array) {
    const at = this.find(name, Type.Bool);
    return at >= 0 && this.bytes[at] === 1;
  }
  string(name: Uint8Array, otherwise = '') {
    const at = this.find(name, Type.String);
    return at < 0 ? otherwise : text.decode(this.bytes.subarray(at + 4, at + 4 + this.view.getUint32(at)));
  }
  /** Mở bản ghi con: vẫn trỏ vào vùng nhớ cũ, không chép. */
  record(name: Uint8Array) {
    const at = this.find(name, Type.Record);
    if (at < 0) return undefined;
    const child = new RecordReader();
    child.bytes = this.bytes;
    child.view = this.view;
    child.start = child.cursor = at + 4;
    child.end = at + 4 + this.view.getUint32(at);
    return child;
  }

  private find(name: Uint8Array, type: number) {
    const found = this.scan(name, type, this.cursor, this.end);
    // không có ở phía sau thì vòng lại phần đầu đã đi qua
    return found >= 0 || this.cursor === this.start ? found : this.scan(name, type, this.start, this.cursor);
  }

  private scan(name: Uint8Array, type: number, from: number, to: number) {
    const { bytes } = this;
    let at = from;
    while (at < to) {
      const length = bytes[at];
      const kind = bytes[at + 1 + length];
      const value = at + 2 + length;
      if (length === name.length && kind === type && this.same(name, at + 1)) {
        this.cursor = at;
        return value;
      }
      at = value + (kind === Type.Number ? 8 : kind === Type.Bool ? 1 : 4 + this.view.getUint32(value));
    }
    return -1;
  }

  private same(name: Uint8Array, at: number) {
    for (let i = 0; i < name.length; i++) if (this.bytes[at + i] !== name[i]) return false;
    return true;
  }
}
