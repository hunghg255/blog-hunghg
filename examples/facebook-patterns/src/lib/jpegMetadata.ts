/**
 * Viết lại ý tưởng của `ImageMetadata` và `SphericalImageUtils` (facebook.com, tải ảnh 360):
 * - đọc thẳng các marker của file JPEG (0xFF + một byte), không giải nén ảnh;
 * - marker không có độ dài (SOI, EOI, RST0–7) nhảy 2 byte, DRI có độ dài cố định, còn lại đọc 2 byte độ dài;
 * - SOFn cho kích thước thật của ảnh, APP1 chứa EXIF ("Exif\0\0") hoặc XMP (namespace của Adobe);
 * - dừng ở SOS: phần sau là dữ liệu ảnh nén, không còn metadata;
 * - từ kích thước, XMP và vài khoá EXIF, đoán ảnh có thể là ảnh 360 để mới hỏi máy chủ.
 * Khác bản gốc: gặp marker lạ vẫn đọc tiếp nhờ độ dài (bản gốc dừng hẳn), không có thư viện EXIF:
 * chỉ đọc Make và Model trong IFD0, đủ cho phép đoán.
 */

export interface JpegSegment {
  marker: number;
  name: string;
  offset: number;
  /** Độ dài theo header, đã gồm 2 byte độ dài; 0 với marker đứng một mình. */
  length: number;
}

export interface JpegMetadata {
  segments: JpegSegment[];
  size: { width: number; height: number } | null;
  exif: Record<string, string> | null;
  xmp: string;
  /** Có APP1 kiểu XMP mở rộng (ảnh 360 lớn hay để phần GPano ở đây). */
  hasExtendedXmp: boolean;
  /** Dừng vì gặp SOS (đọc hết metadata) hay vì hết dữ liệu / hỏng. */
  stoppedAt: 'SOS' | 'EOI' | 'end' | 'corrupt';
}

const EXIF_PREFIX = 'Exif\0\0';
const XMP_PREFIX = 'http://ns.adobe.com/xap/1.0/\0';
const XMP_EXT_PREFIX = 'http://ns.adobe.com/xmp/extension/\0';

/** 0xC0–0xCF trừ DHT (C4), JPG (C8), DAC (CC): các marker Start Of Frame. */
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

export function markerName(m: number): string {
  if (m === 0xd8) return 'SOI';
  if (m === 0xd9) return 'EOI';
  if (m === 0xda) return 'SOS';
  if (m === 0xc4) return 'DHT';
  if (m === 0xdb) return 'DQT';
  if (m === 0xdd) return 'DRI';
  if (m === 0xfe) return 'COM';
  if (m >= 0xd0 && m <= 0xd7) return `RST${m - 0xd0}`;
  if (m >= 0xe0 && m <= 0xef) return `APP${m - 0xe0}`;
  if (SOF.has(m)) return `SOF${m - 0xc0}`;
  return `0x${m.toString(16).toUpperCase()}`;
}

function standalone(m: number): boolean {
  return m === 0xd8 || m === 0xd9 || (m >= 0xd0 && m <= 0xd7) || m === 0x01;
}

function startsWith(b: Uint8Array, at: number, ascii: string): boolean {
  if (at + ascii.length > b.length) return false;
  for (let i = 0; i < ascii.length; i++) if (b[at + i] !== ascii.charCodeAt(i)) return false;
  return true;
}

/** Tìm 0xFF theo sau bởi byte khác 0x00 (byte đệm) và khác 0xFF (byte lấp). */
function nextMarker(b: Uint8Array, from: number): number {
  for (let i = from; i + 1 < b.length; i++) {
    if (b[i] === 0xff && b[i + 1] !== 0x00 && b[i + 1] !== 0xff) return i;
  }
  return -1;
}

export function readJpegMetadata(input: ArrayBuffer | Uint8Array): JpegMetadata {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  const out: JpegMetadata = { segments: [], size: null, exif: null, xmp: '', hasExtendedXmp: false, stoppedAt: 'end' };
  if (b[0] !== 0xff || b[1] !== 0xd8) {
    out.stoppedAt = 'corrupt';
    return out;
  }
  let at = 0;
  while (at < b.length) {
    const pos = nextMarker(b, at);
    if (pos === -1) break;
    const m = b[pos + 1]!;
    const name = markerName(m);
    if (standalone(m)) {
      out.segments.push({ marker: m, name, offset: pos, length: 0 });
      if (m === 0xd9) {
        out.stoppedAt = 'EOI';
        return out;
      }
      at = pos + 2;
      continue;
    }
    if (pos + 3 >= b.length) {
      out.stoppedAt = 'corrupt';
      return out;
    }
    const length = (b[pos + 2]! << 8) | b[pos + 3]!;
    if (length < 2 || pos + 2 + length > b.length) {
      out.stoppedAt = 'corrupt';
      return out;
    }
    out.segments.push({ marker: m, name, offset: pos, length });
    const body = pos + 4;
    const bodyLen = length - 2;
    if (m === 0xe1) readApp1(b, body, bodyLen, out);
    else if (SOF.has(m) && bodyLen >= 5) {
      // body[0] = độ chính xác (bit), [1..2] = cao, [3..4] = rộng, big-endian
      const height = (b[body + 1]! << 8) | b[body + 2]!;
      const width = (b[body + 3]! << 8) | b[body + 4]!;
      if (width > 0 && height > 0) out.size = { width, height };
    }
    if (m === 0xda) {
      out.stoppedAt = 'SOS';
      return out;
    }
    at = pos + 2 + length;
  }
  return out;
}

function readApp1(b: Uint8Array, body: number, len: number, out: JpegMetadata): void {
  if (startsWith(b, body, EXIF_PREFIX)) {
    out.exif ??= readExifStrings(b.subarray(body + EXIF_PREFIX.length, body + len));
  } else if (startsWith(b, body, XMP_PREFIX)) {
    const from = body + XMP_PREFIX.length;
    // fatal: false → byte hỏng thành U+FFFD thay vì ném lỗi
    out.xmp = new TextDecoder('utf-8', { fatal: false }).decode(b.subarray(from, body + len));
  } else if (startsWith(b, body, XMP_EXT_PREFIX)) {
    out.hasExtendedXmp = true;
  }
}

const EXIF_TAGS: Record<number, string> = { 0x010f: 'Make', 0x0110: 'Model', 0x0131: 'Software' };

/** Đọc các thẻ ASCII trong IFD0 của khối TIFF (đủ cho Make/Model). */
export function readExifStrings(tiff: Uint8Array): Record<string, string> {
  const res: Record<string, string> = {};
  if (tiff.length < 8) return res;
  const le = tiff[0] === 0x49 && tiff[1] === 0x49; // "II" little-endian, "MM" big-endian
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const u16 = (o: number) => view.getUint16(o, le);
  const u32 = (o: number) => view.getUint32(o, le);
  const ifd = u32(4);
  if (ifd + 2 > tiff.length) return res;
  const count = u16(ifd);
  for (let i = 0; i < count; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > tiff.length) break;
    const tag = u16(e);
    const type = u16(e + 2);
    const n = u32(e + 4);
    const key = EXIF_TAGS[tag];
    if (!key || type !== 2) continue; // 2 = ASCII
    const start = n <= 4 ? e + 8 : u32(e + 8);
    if (start + n > tiff.length) continue;
    let s = '';
    for (let k = 0; k < n; k++) {
      const c = tiff[start + k]!;
      if (c === 0) break;
      s += String.fromCharCode(c);
    }
    res[key] = s.trim();
  }
  return res;
}

export const PANORAMA_MIN_SIDE = 2048;

export type SphereVerdict =
  | { check: true; reason: 'gpano-in-xmp' | 'shape-and-camera' }
  | { check: false; reason: 'no-metadata' | 'no-size' | 'too-small' | 'not-wide' | 'no-camera' };

/** Có đáng gửi metadata lên máy chủ để hỏi "đây có phải ảnh 360" không. */
export function mayBeSpherical(meta: Pick<JpegMetadata, 'size' | 'exif' | 'xmp'>): SphereVerdict {
  if (!meta.exif && !meta.xmp) return { check: false, reason: 'no-metadata' };
  if (!meta.size) return { check: false, reason: 'no-size' };
  if (meta.xmp.includes('GPano:')) return { check: true, reason: 'gpano-in-xmp' };
  const { width: w, height: h } = meta.size;
  if (Math.max(w, h) < PANORAMA_MIN_SIDE) return { check: false, reason: 'too-small' };
  if (w / h < 2 && h / w < 2) return { check: false, reason: 'not-wide' };
  const exif = meta.exif ?? {};
  if (meta.xmp === '' && (!exif.Make || !exif.Model)) return { check: false, reason: 'no-camera' };
  return { check: true, reason: 'shape-and-camera' };
}

// ---- Dựng một JPEG giả (chỉ phần header) để demo và test ----

export interface FakeJpegOptions {
  width: number;
  height: number;
  make?: string;
  model?: string;
  xmp?: string;
  /** Chèn một khối COM trước SOF, để thấy bộ đọc nhảy qua. */
  comment?: string;
  /** Chèn vài byte 0xFF lấp giữa hai marker (chuẩn cho phép). */
  fillBytes?: number;
}

function segment(marker: number, body: number[]): number[] {
  const len = body.length + 2;
  return [0xff, marker, len >> 8, len & 0xff, ...body];
}

function ascii(s: string): number[] {
  return Array.from(s, (c) => c.charCodeAt(0) & 0xff);
}

function tiffWithStrings(tags: [number, string][]): number[] {
  // big-endian "MM", IFD0 ở offset 8, giá trị chuỗi xếp sau bảng IFD
  const head = [0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8];
  const tableLen = 2 + tags.length * 12 + 4;
  let dataAt = 8 + tableLen;
  const table: number[] = [tags.length >> 8, tags.length & 0xff];
  const data: number[] = [];
  for (const [tag, value] of tags) {
    const bytes = [...ascii(value), 0];
    table.push(tag >> 8, tag & 0xff, 0, 2);
    const n = bytes.length;
    table.push((n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
    if (n <= 4) {
      const pad = [...bytes, 0, 0, 0, 0].slice(0, 4);
      table.push(...pad);
    } else {
      table.push((dataAt >>> 24) & 0xff, (dataAt >>> 16) & 0xff, (dataAt >>> 8) & 0xff, dataAt & 0xff);
      data.push(...bytes);
      dataAt += n;
    }
  }
  table.push(0, 0, 0, 0);
  return [...head, ...table, ...data];
}

export function buildFakeJpeg(o: FakeJpegOptions): Uint8Array {
  const parts: number[] = [0xff, 0xd8];
  parts.push(...segment(0xe0, [...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]));
  const tags: [number, string][] = [];
  if (o.make) tags.push([0x010f, o.make]);
  if (o.model) tags.push([0x0110, o.model]);
  if (tags.length) parts.push(...segment(0xe1, [...ascii(EXIF_PREFIX), ...tiffWithStrings(tags)]));
  if (o.xmp) parts.push(...segment(0xe1, [...ascii(XMP_PREFIX), ...new TextEncoder().encode(o.xmp)]));
  if (o.comment) parts.push(...segment(0xfe, ascii(o.comment)));
  for (let i = 0; i < (o.fillBytes ?? 0); i++) parts.push(0xff);
  parts.push(...segment(0xdb, new Array(65).fill(1)));
  parts.push(...segment(0xc0, [8, o.height >> 8, o.height & 0xff, o.width >> 8, o.width & 0xff, 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1]));
  parts.push(...segment(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 0x3f, 0]));
  // vài byte "dữ liệu nén", có 0xFF 0x00 (byte đệm) để chắc bộ đọc đã dừng trước đó
  parts.push(0x12, 0xff, 0x00, 0x34, 0xff, 0xd9);
  return new Uint8Array(parts);
}
