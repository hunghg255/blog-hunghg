/**
 * Nén log/trace ngay trên trình duyệt, viết lại từ ý tưởng của BanzaiCompressionUtils,
 * SnappyCompress, SnappyCompressUtil và FBLoomSerializer trong bundle Facebook.
 *
 * - Snappy viết bằng JS thuần: nhanh, đồng bộ, tỉ lệ nén vừa phải. Dùng khi không có CompressionStream.
 * - CompressionStream('deflate'): native, bất đồng bộ, nén tốt hơn. Ưu tiên khi trình duyệt có.
 * - Chỉ dùng bản nén khi nó THẬT SỰ nhỏ hơn bản gốc.
 * - Trace hiệu năng ghi dạng NDJSON với thời gian là delta micro-giây so với event trước,
 *   để các dòng giống nhau hơn và nén tốt hơn.
 *
 * Định dạng Snappy theo mô tả công khai: https://github.com/google/snappy/blob/main/format_description.txt
 */

// ---------- Snappy: nén ----------

const BLOCK = 1 << 16; // nén từng khối 64 KB, offset của lệnh copy luôn < 65536
const MAX_HASH_BITS = 14;
const tables: Uint16Array[] = []; // tái dùng bảng băm theo kích thước, đỡ cấp phát mỗi lần nén

const load32 = (a: Uint8Array, i: number) => (a[i] | (a[i + 1] << 8) | (a[i + 2] << 16) | (a[i + 3] << 24)) >>> 0;
const hash = (v: number, shift: number) => Math.imul(v, 0x1e35a7bd) >>> shift;
const eq4 = (a: Uint8Array, i: number, j: number) =>
  a[i] === a[j] && a[i + 1] === a[j + 1] && a[i + 2] === a[j + 2] && a[i + 3] === a[j + 3];

export function maxCompressedLength(n: number) {
  return 32 + n + Math.floor(n / 6);
}

function writeVarint(n: number, out: Uint8Array, op: number) {
  do {
    let b = n & 0x7f;
    n >>>= 7;
    if (n > 0) b |= 0x80;
    out[op++] = b;
  } while (n > 0);
  return op;
}

function emitLiteral(src: Uint8Array, from: number, len: number, out: Uint8Array, op: number) {
  if (len === 0) return op; // khớp ngay sau một lệnh copy: không có literal xen giữa
  const n = len - 1;
  if (n < 60) {
    out[op++] = n << 2;
  } else if (n < 256) {
    out[op++] = 60 << 2;
    out[op++] = n;
  } else {
    out[op++] = 61 << 2;
    out[op++] = n & 0xff;
    out[op++] = n >>> 8;
  }
  out.set(src.subarray(from, from + len), op);
  return op + len;
}

function emitCopyOnce(out: Uint8Array, op: number, offset: number, len: number) {
  if (len < 12 && offset < 2048) {
    // copy 1 byte offset: 4..11 byte, offset 11 bit
    out[op++] = 1 | ((len - 4) << 2) | ((offset >>> 8) << 5);
    out[op++] = offset & 0xff;
  } else {
    // copy 2 byte offset: 1..64 byte
    out[op++] = 2 | ((len - 1) << 2);
    out[op++] = offset & 0xff;
    out[op++] = offset >>> 8;
  }
  return op;
}

function emitCopy(out: Uint8Array, op: number, offset: number, len: number) {
  // mỗi lệnh copy dài tối đa 64; tách sao cho phần cuối còn ≥ 4 byte
  while (len >= 68) {
    op = emitCopyOnce(out, op, offset, 64);
    len -= 64;
  }
  if (len > 64) {
    op = emitCopyOnce(out, op, offset, 60);
    len -= 60;
  }
  return emitCopyOnce(out, op, offset, len);
}

function compressBlock(src: Uint8Array, start: number, end: number, out: Uint8Array, op: number) {
  const len = end - start;
  let bits = 8;
  while (1 << bits < len && bits < MAX_HASH_BITS) bits++;
  const table = (tables[bits] ??= new Uint16Array(1 << bits));
  table.fill(0);
  const shift = 32 - bits;

  let ip = start;
  let nextEmit = start;
  const ipLimit = end - 15; // chừa lề để load32 không đọc quá cuối
  if (len >= 15) {
    ip++;
    let skip = 32;
    while (ip < ipLimit) {
      const h = hash(load32(src, ip), shift);
      const candidate = start + table[h];
      table[h] = ip - start;
      if (candidate < ip && eq4(src, candidate, ip)) {
        op = emitLiteral(src, nextEmit, ip - nextEmit, out, op);
        let m = 4;
        while (ip + m < end && src[ip + m] === src[candidate + m]) m++;
        op = emitCopy(out, op, ip - candidate, m);
        ip += m;
        nextEmit = ip;
        skip = 32;
        if (ip < ipLimit) table[hash(load32(src, ip - 1), shift)] = ip - 1 - start;
        continue;
      }
      // không khớp: bước nhảy tăng dần sau mỗi 32 lần trượt, để dữ liệu khó nén không tốn thời gian
      ip += skip >>> 5;
      skip++;
    }
  }
  if (nextEmit < end) op = emitLiteral(src, nextEmit, end - nextEmit, out, op);
  return op;
}

export function snappyCompress(src: Uint8Array): Uint8Array {
  const out = new Uint8Array(maxCompressedLength(src.length));
  let op = writeVarint(src.length, out, 0);
  for (let pos = 0; pos < src.length; pos += BLOCK) {
    op = compressBlock(src, pos, Math.min(src.length, pos + BLOCK), out, op);
  }
  return out.slice(0, op);
}

// ---------- Snappy: giải nén ----------

function readVarint(a: Uint8Array): { value: number; pos: number } {
  let value = 0;
  let shift = 0;
  let pos = 0;
  while (pos < a.length && shift < 35) {
    const b = a[pos++];
    value += (b & 0x7f) * 2 ** shift;
    if (b < 0x80) return { value, pos };
    shift += 7;
  }
  throw new Error('Snappy: độ dài varint hỏng');
}

export type SnappyToken =
  | { type: 'literal'; length: number; start: number }
  | { type: 'copy'; length: number; offset: number; start: number };

/** Giải nén; nếu truyền `tokens` thì ghi lại từng lệnh literal/copy để hiển thị. */
export function snappyUncompress(src: Uint8Array, tokens?: SnappyToken[]): Uint8Array {
  const { value: n, pos } = readVarint(src);
  const out = new Uint8Array(n);
  let ip = pos;
  let op = 0;
  while (ip < src.length) {
    const tag = src[ip++];
    const kind = tag & 3;
    if (kind === 0) {
      let len = (tag >>> 2) + 1;
      if (len > 60) {
        const extra = len - 60; // 1..4 byte độ dài
        if (ip + extra > src.length) throw new Error('Snappy: literal cụt');
        len = 0;
        for (let k = 0; k < extra; k++) len += src[ip + k] * 2 ** (8 * k);
        len += 1;
        ip += extra;
      }
      if (ip + len > src.length || op + len > n) throw new Error('Snappy: literal vượt biên');
      tokens?.push({ type: 'literal', length: len, start: op });
      out.set(src.subarray(ip, ip + len), op);
      ip += len;
      op += len;
      continue;
    }
    let len: number;
    let offset: number;
    if (kind === 1) {
      len = ((tag >>> 2) & 7) + 4;
      offset = ((tag >>> 5) << 8) | src[ip++];
    } else if (kind === 2) {
      len = (tag >>> 2) + 1;
      offset = src[ip] | (src[ip + 1] << 8);
      ip += 2;
    } else {
      len = (tag >>> 2) + 1;
      offset = (src[ip] | (src[ip + 1] << 8) | (src[ip + 2] << 16) | (src[ip + 3] << 24)) >>> 0;
      ip += 4;
    }
    if (offset === 0 || offset > op || op + len > n) throw new Error('Snappy: lệnh copy không hợp lệ');
    tokens?.push({ type: 'copy', length: len, offset, start: op });
    // chép từng byte: offset < len nghĩa là lặp lại chính phần vừa chép (kiểu RLE)
    for (let k = 0; k < len; k++) out[op + k] = out[op - offset + k];
    op += len;
  }
  if (op !== n) throw new Error('Snappy: thiếu dữ liệu');
  return out;
}

// ---------- base64 ----------

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/**
 * Bản mô phỏng SnappyCompressUtil.compressStringToSnappy: chép từng charCode vào Uint8Array,
 * gặp ký tự > 127 thì bỏ cuộc và trả null (người gọi coi như "không nén được").
 */
export function fbCompressStringToSnappyBase64(text: string): string | null {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c > 127) return null;
    bytes[i] = c;
  }
  return toBase64(snappyCompress(bytes));
}

// ---------- CompressionStream ----------

export type StreamFormat = 'deflate' | 'gzip' | 'deflate-raw';

export function supportsCompressionStream(format: StreamFormat = 'deflate') {
  if (typeof CompressionStream === 'undefined' || typeof Response === 'undefined') return false;
  try {
    new CompressionStream(format);
    return true;
  } catch {
    return false;
  }
}

export async function streamCompress(data: Uint8Array, format: StreamFormat = 'deflate'): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream(format));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function streamDecompress(data: Uint8Array, format: StreamFormat = 'deflate'): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream(format));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// ---------- chọn cách nén cho một lô log ----------

export type Encoding = '' | 'snappy' | 'deflate';

export interface Packed {
  encoding: Encoding;
  body: Uint8Array;
  /** số byte UTF-8 của JSON gốc */
  rawBytes: number;
  ms: number;
}

/**
 * Nén một lô log. Có CompressionStream thì dùng deflate (bất đồng bộ, không chặn main thread lâu),
 * không thì Snappy (đồng bộ). Kết quả không nhỏ hơn bản gốc thì gửi bản gốc.
 */
export async function packBatch(posts: unknown, prefer: 'deflate' | 'snappy' = 'deflate'): Promise<Packed> {
  const t0 = performance.now();
  const raw = new TextEncoder().encode(JSON.stringify(posts));
  let body: Uint8Array = raw;
  let encoding: Encoding = '';
  try {
    if (prefer === 'deflate' && supportsCompressionStream('deflate')) {
      const z = await streamCompress(raw, 'deflate');
      if (z.length < raw.length) [body, encoding] = [z, 'deflate'];
    } else {
      const s = snappyCompress(raw);
      if (s.length < raw.length) [body, encoding] = [s, 'snappy'];
    }
  } catch {
    // nén lỗi thì gửi bản gốc, không làm mất log
  }
  return { encoding, body, rawBytes: raw.length, ms: performance.now() - t0 };
}

/**
 * Gói nhiều lô thành FormData. Lô đã nén (nhị phân) đi riêng thành một phần Blob,
 * trong JSON chỉ giữ tên phần (giống outOfBandsPosts): không phải base64, không tốn thêm 33%.
 */
export function toFormData(batches: Packed[]): FormData {
  const fd = new FormData();
  const meta = batches.map((b, i) => {
    if (b.encoding === '') return { compression: '', posts: new TextDecoder().decode(b.body) };
    fd.append(`post_${i}`, new Blob([b.body as BlobPart], { type: 'application/octet-stream' }));
    return { compression: b.encoding, posts: `post_${i}` };
  });
  fd.append('q', JSON.stringify(meta));
  return fd;
}

// ---------- trace NDJSON với thời gian delta ----------

export interface TraceEvent {
  /** thời điểm, mili-giây (performance.timeOrigin + now) */
  t: number;
  type: string;
  args: Array<string | number>;
}

/**
 * Dòng đầu: JSON header. Mỗi dòng sau: [deltaMicro, type, ...args].
 * Delta tính so với event TRƯỚC (event đầu so với 0, tức là thời điểm tuyệt đối).
 * Event nằm ngoài [start, end] của trace bị bỏ.
 */
export function encodeTrace(header: { start: number; end: number } & Record<string, unknown>, events: TraceEvent[], delta = true): string {
  const startUs = Math.round(header.start * 1000);
  const endUs = Math.round(header.end * 1000);
  let out = JSON.stringify({ ...header, start_time_us: startUs, end_time_us: endUs }) + '\n';
  let prev = 0;
  for (const e of events) {
    const us = Math.round(e.t * 1000);
    if (us < startUs || us > endUs) continue;
    const time = delta ? us - prev : us;
    prev = us;
    out += JSON.stringify([time, e.type, ...e.args]) + '\n';
  }
  return out;
}

export function decodeTrace(text: string): { header: Record<string, unknown>; events: Array<{ us: number; type: string; args: Array<string | number> }> } {
  const lines = text.split('\n').filter(Boolean);
  const header = JSON.parse(lines[0]);
  let acc = 0;
  const events = lines.slice(1).map((l) => {
    const [d, type, ...args] = JSON.parse(l) as [number, string, ...Array<string | number>];
    acc += d;
    return { us: acc, type, args };
  });
  return { header, events };
}
