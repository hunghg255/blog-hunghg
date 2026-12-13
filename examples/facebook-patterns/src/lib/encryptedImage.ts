/**
 * Viết lại ý tưởng của `EncryptedImg` + `EncryptedImgUtils` (facebook.com): ảnh trên CDN là khối byte
 * đã mã hoá AES-GCM, khoá đi kèm trong URL dưới tham số `ek` (hex). Trình duyệt:
 * - tách `ek` ra khỏi URL TRƯỚC khi tải, nên request tới CDN không mang khoá;
 * - tải dạng ArrayBuffer, bỏ 2 byte đầu, lấy 12 byte tiếp theo làm IV, phần còn lại là bản mã kèm thẻ
 *   xác thực 128 bit;
 * - giải mã bằng WebCrypto rồi gắn vào <img> hoặc background-image; kiểu ảnh lấy từ header Content-Type.
 * Khác bản gốc: báo lỗi thay vì nuốt (bản gốc `catch(function(){})`, ảnh cứ trống), dùng Blob URL thay vì
 * data URL dựng bằng nối từng ký tự, và có thể đọc khoá từ phần `#` (không bao giờ được gửi đi).
 */

export const KEY_PARAM = 'ek';
export const HEADER_BYTES = 2;
export const IV_BYTES = 12;
export const TAG_BITS = 128;

export function isEncrypted(url: string): boolean {
  if (/^data:/.test(url)) return false;
  return /\?(ek=|.*&ek=)/.test(url) || /#(.*&)?ek=/.test(url);
}

/** Tách khoá khỏi URL. Khoá ở query (như bản gốc) hoặc ở phần `#`. */
export function extractKey(url: string, base = 'https://example.invalid'): { url: string; keyHex: string | null; from: 'query' | 'hash' | null } {
  const u = new URL(url, base);
  let keyHex = u.searchParams.get(KEY_PARAM);
  let from: 'query' | 'hash' | null = keyHex ? 'query' : null;
  u.searchParams.delete(KEY_PARAM);
  if (!keyHex && u.hash) {
    const h = new URLSearchParams(u.hash.slice(1));
    keyHex = h.get(KEY_PARAM);
    if (keyHex) {
      from = 'hash';
      h.delete(KEY_PARAM);
      u.hash = h.toString();
    }
  }
  const out = url.startsWith('http') ? u.toString() : u.toString().replace(base, '');
  return { url: out, keyHex, from };
}

export function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  if (hex.length % 2 !== 0 || /[^0-9a-f]/i.test(hex)) throw new Error('Khoá không phải chuỗi hex hợp lệ');
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export interface Payload {
  header: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: Uint8Array<ArrayBuffer>;
}

/** Bố cục khối byte: [2 byte đầu][12 byte IV][bản mã + 16 byte thẻ]. */
export function splitPayload(buf: ArrayBuffer): Payload {
  const all = new Uint8Array(buf);
  if (all.length < HEADER_BYTES + IV_BYTES + TAG_BITS / 8) throw new Error('Khối byte quá ngắn để là ảnh đã mã hoá');
  return {
    header: all.slice(0, HEADER_BYTES),
    iv: all.slice(HEADER_BYTES, HEADER_BYTES + IV_BYTES),
    ciphertext: all.slice(HEADER_BYTES + IV_BYTES),
  };
}

/** Lấy kiểu ảnh từ header thô; bản gốc mặc định image/jpeg. */
export function contentTypeOf(headers: string | Headers | null | undefined): string {
  if (!headers) return 'image/jpeg';
  if (typeof headers !== 'string') return headers.get('content-type')?.split(';')[0].trim() || 'image/jpeg';
  const m = headers.toLowerCase().match(/content-type:\s?([\w/+.-]*)/);
  return m && m[1] ? m[1] : 'image/jpeg';
}

export async function decryptPayload(keyHex: string, buf: ArrayBuffer, subtle: SubtleCrypto = crypto.subtle): Promise<ArrayBuffer> {
  const { iv, ciphertext } = splitPayload(buf);
  const alg = { name: 'AES-GCM', iv, tagLength: TAG_BITS } as const;
  const key = await subtle.importKey('raw', hexToBytes(keyHex), alg, false, ['decrypt']);
  return subtle.decrypt(alg, key, ciphertext);
}

/** Phía "server" của demo và test: mã hoá ảnh theo cùng bố cục. */
export async function encryptForCdn(
  plain: Uint8Array<ArrayBuffer>,
  keyHex: string,
  options: { header?: Uint8Array<ArrayBuffer>; iv?: Uint8Array<ArrayBuffer>; subtle?: SubtleCrypto } = {},
): Promise<ArrayBuffer> {
  const subtle = options.subtle ?? crypto.subtle;
  const iv = options.iv ?? crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const header = options.header ?? new Uint8Array([1, 0]);
  const alg = { name: 'AES-GCM', iv, tagLength: TAG_BITS } as const;
  const key = await subtle.importKey('raw', hexToBytes(keyHex), alg, false, ['encrypt']);
  const ct = new Uint8Array(await subtle.encrypt(alg, key, plain));
  const out = new Uint8Array(header.length + iv.length + ct.length);
  out.set(header, 0);
  out.set(iv, header.length);
  out.set(ct, header.length + iv.length);
  return out.buffer;
}

export function randomKeyHex(bits: 128 | 256 = 128): string {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(bits / 8)));
}

/** Data URL kiểu bản gốc nhưng ghép theo khối, không nối từng ký tự. */
export function toDataUrl(buf: ArrayBuffer, type: string): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(bin)}`;
}

export type LoadResult =
  | { ok: true; src: string; type: string; encrypted: boolean; requestedUrl: string; bytes: number }
  | { ok: false; error: string; requestedUrl: string };

/**
 * Tải và giải mã. `fetchImpl` nhận URL ĐÃ bỏ khoá. Mặc định trả Blob URL; nhớ `URL.revokeObjectURL`
 * khi ảnh không còn dùng.
 */
export async function loadEncryptedImage(
  url: string,
  options: { fetchImpl?: (u: string) => Promise<Response>; subtle?: SubtleCrypto; as?: 'blob' | 'data' } = {},
): Promise<LoadResult> {
  const { url: clean, keyHex } = extractKey(url);
  const fetchImpl = options.fetchImpl ?? ((u: string) => fetch(u));
  try {
    const res = await fetchImpl(clean);
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}`, requestedUrl: clean };
    const buf = await res.arrayBuffer();
    const type = contentTypeOf(res.headers);
    const plain = keyHex ? await decryptPayload(keyHex, buf, options.subtle) : buf;
    const src = options.as === 'data' ? toDataUrl(plain, type) : URL.createObjectURL(new Blob([plain], { type }));
    return { ok: true, src, type, encrypted: !!keyHex, requestedUrl: clean, bytes: plain.byteLength };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // AES-GCM sai khoá hoặc dữ liệu bị sửa: WebCrypto ném OperationError
    return { ok: false, error: msg || 'Giải mã thất bại', requestedUrl: clean };
  }
}
