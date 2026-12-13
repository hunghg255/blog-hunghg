/**
 * Đổi màu da và giới tính của emoji bằng thao tác trên mảng code point.
 * Viết lại từ SkinToneEmoji.bs và MessengerEmojiTransitionMapping.bs (ReasonML biên dịch ra JS) của Messenger.
 *
 * Quy ước của bản gốc: emoji là mảng số, VS16 (U+FE0F, "hiện dạng emoji") nếu có thì nằm cuối.
 * - applyTone: bỏ FE0F cuối, nối màu da, nối lại FE0F.
 * - applyGender: bỏ FE0F cuối, nối ZWJ + ♀/♂, nối lại FE0F.
 * Hai hàm đều chỉ nhìn phần tử CUỐI, nên thứ tự áp dụng quyết định kết quả có đúng chuẩn không.
 */

export const VS16 = 0xfe0f;
export const ZWJ = 0x200d;
export const FEMALE = 0x2640;
export const MALE = 0x2642;
/** Năm màu da Fitzpatrick 1-2 … 6. Bản gốc có thêm 0 ở đầu mảng (nghĩa là "không màu"). */
export const TONES = [0x1f3fb, 0x1f3fc, 0x1f3fd, 0x1f3fe, 0x1f3ff] as const;

export const toCps = (s: string) => [...s].map((c) => c.codePointAt(0)!);
export const fromCps = (cps: number[]) => String.fromCodePoint(...cps);
export const hex = (cps: number[]) => cps.map((c) => c.toString(16).toUpperCase().padStart(4, '0')).join(' ');

const last = (a: number[]) => a[a.length - 1];
const isTone = (c: number) => (TONES as readonly number[]).includes(c);
const isGender = (c: number) => c === FEMALE || c === MALE;

export const hasVS16 = (a: number[]) => last(a) === VS16;
export const stripVS16 = (a: number[]) => (hasVS16(a) ? a.slice(0, -1) : a);
export const addVS16 = (a: number[]) => (hasVS16(a) ? a : [...a, VS16]);

/** Màu da ở cuối (sau khi bỏ FE0F), hoặc 0. */
export function getTone(a: number[]): number {
  const b = stripVS16(a);
  return b.length > 1 && isTone(last(b)) ? last(b) : 0;
}

/** Bản gốc: nếu đã có màu da ở cuối thì giữ nguyên, không thì nối vào cuối (trước FE0F). */
export function applyToneOriginal(a: number[], tone: number): number[] {
  if (!tone) return a;
  const vs = hasVS16(a);
  const body = stripVS16(a);
  if (getTone(body)) return a;
  const out = [...body, tone];
  return vs ? [...out, VS16] : out;
}

export function removeToneOriginal(a: number[]): number[] {
  const vs = hasVS16(a);
  const tone = vs ? getTone(a.slice(0, -1)) : getTone(a);
  if (!tone) return a;
  return vs ? addVS16(a.slice(0, -2)) : a.slice(0, -1);
}

export function getGender(a: number[]): number {
  const b = stripVS16(a);
  return b.length > 1 && isGender(last(b)) ? last(b) : 0;
}

/** Bản gốc: nối ZWJ + giới tính vào cuối (trước FE0F). */
export function applyGenderOriginal(a: number[], gender: number): number[] {
  if (!gender) return a;
  const vs = hasVS16(a);
  const body = stripVS16(a);
  if (getGender(body)) return a;
  const out = [...body, ZWJ, gender];
  return vs ? [...out, VS16] : out;
}

/* ---------------- Bản sửa: theo cấu trúc chuỗi emoji của Unicode ---------------- */

/**
 * Tách emoji (một cụm) thành các phần nối bằng ZWJ. Mỗi phần: base, màu da (nếu có), FE0F (nếu có).
 * Ví dụ 🏃🏽‍♀️ = [🏃 🏽] ZWJ [♀ FE0F].
 */
export interface Part {
  base: number[];
  tone: number;
  vs16: boolean;
}

export function parse(a: number[]): Part[] {
  const parts: Part[] = [];
  let cur: Part = { base: [], tone: 0, vs16: false };
  for (const c of a) {
    if (c === ZWJ) {
      parts.push(cur);
      cur = { base: [], tone: 0, vs16: false };
    } else if (isTone(c)) cur.tone = c;
    else if (c === VS16) cur.vs16 = true;
    else cur.base.push(c);
  }
  parts.push(cur);
  return parts;
}

export function serialize(parts: Part[]): number[] {
  const out: number[] = [];
  parts.forEach((p, i) => {
    if (i) out.push(ZWJ);
    out.push(...p.base);
    // Chuẩn RGI: có màu da thì bỏ FE0F (màu da đã buộc hiện dạng emoji).
    if (p.tone) out.push(p.tone);
    else if (p.vs16) out.push(VS16);
  });
  return out;
}

/**
 * Màu da vào ngay sau base của phần đầu, và của các phần khác cũng là người (cặp đôi 👩‍❤️‍👨).
 * Không bao giờ vào ♀/♂ hay đồ vật (💻 trong 👩‍💻).
 */
export function applyTone(a: number[], tone: number): number[] {
  const parts = parse(a);
  parts.forEach((p, i) => {
    if (i === 0 || isLikelyPersonBase(p.base[0])) p.tone = tone;
  });
  return serialize(parts);
}

/**
 * Bỏ màu da. Ký tự trong BMP như ✌ ☝ ✍ ⛹ mặc định hiện dạng chữ, nên trả lại FE0F cho chúng
 * (FE0F đã bị bỏ khi thêm màu da).
 */
export function removeTone(a: number[]): number[] {
  return serialize(parse(a).map((p) => (p.tone ? { ...p, tone: 0, vs16: p.vs16 || (p.base[0] ?? 0) < 0x1f000 } : p)));
}

/** Giới tính: thay nếu đã có, không thì thêm ZWJ + ♀/♂ + FE0F vào cuối. Giữ màu da ở phần đầu. */
export function applyGender(a: number[], gender: number): number[] {
  const parts = parse(a);
  const g = parts.find((p) => isGender(p.base[0]));
  if (g) g.base = [gender];
  else parts.push({ base: [gender], tone: 0, vs16: true });
  return serialize(parts);
}

/** Đủ để demo: các base "người" thường gặp trong chuỗi ZWJ (👨 👩 🧑 👦 👧). */
function isLikelyPersonBase(c: number | undefined) {
  return c !== undefined && [0x1f468, 0x1f469, 0x1f9d1, 0x1f466, 0x1f467].includes(c);
}

/** Chuẩn hoá để so sánh hai chuỗi: bỏ mọi FE0F (như khoá ảnh của Facebook bỏ `_fe0f`). */
export const sameEmoji = (a: number[], b: number[]) => hex(a.filter((c) => c !== VS16)) === hex(b.filter((c) => c !== VS16));

/** Một số emoji mẫu cho demo. */
export const SAMPLES: { label: string; cps: number[] }[] = [
  { label: '👍 thích', cps: [0x1f44d] },
  { label: '✌️ chữ V (có FE0F)', cps: [0x270c, VS16] },
  { label: '🏃 chạy', cps: [0x1f3c3] },
  { label: '🏃‍♀️ nữ chạy', cps: [0x1f3c3, ZWJ, FEMALE, VS16] },
  { label: '👩‍💻 lập trình viên', cps: [0x1f469, ZWJ, 0x1f4bb] },
  { label: '🕵️ thám tử', cps: [0x1f575, VS16] },
];
