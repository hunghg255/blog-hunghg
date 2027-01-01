/**
 * Để file ở một máy chủ không đáng tin: nó chỉ giữ bản mã hoá, còn khoá và mã băm từng đoạn lấy từ server gốc.
 * Theo cách TDLib tải file qua CDN (td/telegram/files/FileDownloader.cpp). Viết lại từ đầu bằng WebCrypto.
 */
export interface Ticket {
  size: number;
  chunkSize: number;
  key: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  /** SHA-256 của từng đoạn sau khi giải mã */
  hashes: string[];
}

const toHex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (data: Uint8Array<ArrayBuffer>) => toHex(await crypto.subtle.digest('SHA-256', data));
const importKey = (key: Uint8Array<ArrayBuffer>) => crypto.subtle.importKey('raw', key, 'AES-CTR', false, ['encrypt', 'decrypt']);

/** AES-CTR: bộ đếm của đoạn bắt đầu ở byte `offset` là offset / 16, nên giải mã được từ giữa file. */
export function counterAt(iv: Uint8Array, offset: number) {
  if (offset % 16) throw new Error('Đoạn phải bắt đầu ở bội của 16 byte');
  const counter = new Uint8Array(iv);
  new DataView(counter.buffer).setUint32(12, offset / 16);
  return counter;
}

const ctr = (iv: Uint8Array, offset: number) => ({ name: 'AES-CTR', counter: counterAt(iv, offset), length: 32 });

/** Server gốc: mã hoá một lần, đưa bản mã cho CDN, giữ lại tấm vé. */
export async function seal(file: Uint8Array<ArrayBuffer>, chunkSize: number): Promise<{ sealed: Uint8Array<ArrayBuffer>; ticket: Ticket }> {
  const key = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(16));
  iv.fill(0, 12); // bốn byte cuối để dành cho bộ đếm
  const sealed = new Uint8Array(await crypto.subtle.encrypt(ctr(iv, 0), await importKey(key), file));
  const hashes: string[] = [];
  for (let offset = 0; offset < file.length; offset += chunkSize) hashes.push(await sha256(file.slice(offset, offset + chunkSize)));
  return { sealed, ticket: { size: file.length, chunkSize, key, iv, hashes } };
}

export class TamperedError extends Error {}

/** Client: lấy một đoạn bất kỳ từ CDN, giải mã, so mã băm rồi mới đưa cho ai dùng. */
export async function openChunk(ticket: Ticket, index: number, fetchRange: (start: number, end: number) => Promise<Uint8Array<ArrayBuffer>>) {
  const start = index * ticket.chunkSize;
  const end = Math.min(ticket.size, start + ticket.chunkSize);
  const data = await fetchRange(start, end);
  const plain = new Uint8Array(await crypto.subtle.decrypt(ctr(ticket.iv, start), await importKey(ticket.key), data));
  if (plain.length !== end - start || (await sha256(plain)) !== ticket.hashes[index]) throw new TamperedError(`Đoạn ${index} không khớp mã băm`);
  return plain;
}
