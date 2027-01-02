/**
 * Ghi nhị phân hai lượt: lượt đầu chỉ cộng độ dài, lượt sau ghi vào đúng một vùng nhớ vừa khít.
 * Theo ý tưởng TlStorerCalcLength và TlStorerUnsafe của TDLib (tdutils/td/utils/tl_storers.h). Viết lại từ đầu.
 */
export interface Sink {
  u32(value: number): void;
  f64(value: number): void;
  text(value: string): void;
}

/** Số byte UTF-8 của một chuỗi, không tạo mảng nào. */
export function utf8Length(text: string) {
  let bytes = text.length;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit < 0x80) continue;
    if (unit < 0x800) bytes += 1;
    else if (unit >= 0xd800 && unit < 0xdc00 && (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      bytes += 2; // cặp thay thế: 2 đơn vị thành 4 byte
      i++;
    } else bytes += 2;
  }
  return bytes;
}

class Measure implements Sink {
  length = 0;
  u32() {
    this.length += 4;
  }
  f64() {
    this.length += 8;
  }
  text(value: string) {
    this.length += 4 + utf8Length(value);
  }
}

const encoder = new TextEncoder();

class Writer implements Sink {
  at = 0;
  private view: DataView;
  constructor(private bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  u32(value: number) {
    this.view.setUint32(this.at, value, true);
    this.at += 4;
  }
  f64(value: number) {
    this.view.setFloat64(this.at, value, true);
    this.at += 8;
  }
  text(value: string) {
    const { written } = encoder.encodeInto(value, this.bytes.subarray(this.at + 4));
    this.u32(written);
    this.at += written;
  }
}

/** `store` được gọi hai lần với cùng dữ liệu, nên nó phải ghi y hệt nhau ở cả hai lần. */
export function encodeExact(store: (sink: Sink) => void, allocate = (length: number) => new Uint8Array(length)) {
  const measure = new Measure();
  store(measure);
  const bytes = allocate(measure.length);
  const writer = new Writer(bytes);
  store(writer);
  if (writer.at !== measure.length) throw new Error(`hai lượt lệch nhau: ${measure.length} và ${writer.at}`);
  return bytes;
}

/** Cách quen: vùng nhớ tự nới gấp đôi, xong thì cắt phần thừa. Để so sánh. */
export class GrowingWriter implements Sink {
  private bytes = new Uint8Array(256);
  private view = new DataView(this.bytes.buffer);
  private at = 0;
  /** tổng số byte đã xin cấp phát, để đo */
  allocated = 256;

  private reserve(extra: number) {
    if (this.at + extra <= this.bytes.length) return;
    const next = new Uint8Array(Math.max(this.bytes.length * 2, this.at + extra));
    next.set(this.bytes.subarray(0, this.at));
    this.allocated += next.length;
    this.bytes = next;
    this.view = new DataView(next.buffer);
  }
  u32(value: number) {
    this.reserve(4);
    this.view.setUint32(this.at, value, true);
    this.at += 4;
  }
  f64(value: number) {
    this.reserve(8);
    this.view.setFloat64(this.at, value, true);
    this.at += 8;
  }
  text(value: string) {
    this.reserve(4 + value.length * 3); // không biết trước nên phải chừa chỗ cho trường hợp xấu nhất
    const { written } = encoder.encodeInto(value, this.bytes.subarray(this.at + 4));
    this.view.setUint32(this.at, written, true);
    this.at += 4 + written;
  }
  finish() {
    this.allocated += this.at;
    return this.bytes.slice(0, this.at);
  }
}
