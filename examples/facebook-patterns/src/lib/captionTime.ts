/**
 * Định dạng và đọc mốc thời gian của phụ đề: `mm:ss.mmm` cho ô nhập, `HH:MM:SS,mmm` cho SRT, `HH:MM:SS.mmm` cho
 * WebVTT.
 *
 * - Tính bằng số nguyên mili giây, không đi qua `Date`, nên không có múi giờ và không quay vòng sau 60 phút hay 24 giờ.
 * - `mm:ss` và `mm:ss.mmm` tự thêm phần giờ khi mốc từ một giờ trở lên (`hours: 'auto'`), thay vì nuốt mất giờ.
 * - Số âm, `NaN` hay vô cực ném `RangeError`: mốc phụ đề không có giá trị âm.
 * - `parseClock` nhận `[hh:]mm:ss[.,]f` với 1 tới 3 chữ số phần lẻ, hiểu `.5` là 500 ms, kiểm phút và giây dưới 60,
 *   trả `null` khi sai, để phân biệt "0" với "không đọc được".
 *
 * `legacyFormat` và `legacyParse` tái hiện bản gốc: định dạng bằng `new Date(ms)` theo UTC rồi lấy phút, giây,
 * mili giây; đọc bằng regex `^\d*:\d*\.\d*$` và `parseInt` từng phần, lỗi thì trả `0`.
 *
 * Ý tưởng từ TimeFormatUtil của Facebook. Đây là bản viết lại.
 */

export type ClockStyle = 'mm:ss.mmm' | 'mm:ss' | 'srt' | 'vtt';

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function formatClock(ms: number, style: ClockStyle = 'mm:ss.mmm', hours: 'auto' | 'always' = 'auto'): string {
  if (!Number.isFinite(ms) || ms < 0) throw new RangeError(`Mốc thời gian không hợp lệ: ${ms}`);
  const total = Math.round(ms);
  const milli = total % 1000;
  const sec = Math.floor(total / 1000) % 60;
  const min = Math.floor(total / 60000) % 60;
  const hr = Math.floor(total / 3600000);
  if (style === 'srt' || style === 'vtt') {
    return `${pad(hr)}:${pad(min)}:${pad(sec)}${style === 'srt' ? ',' : '.'}${pad(milli, 3)}`;
  }
  const head = hr > 0 || hours === 'always' ? `${hr}:${pad(min)}` : pad(min);
  return style === 'mm:ss' ? `${head}:${pad(sec)}` : `${head}:${pad(sec)}.${pad(milli, 3)}`;
}

const CLOCK = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/;

export function parseClock(text: string): number | null {
  const m = CLOCK.exec(text.trim());
  if (!m) return null;
  const h = m[1] ? Number(m[1]) : 0;
  const min = Number(m[2]);
  const sec = Number(m[3]);
  if (min > 59 || sec > 59) return null;
  const frac = m[4] ? Number(m[4].padEnd(3, '0')) : 0;
  return ((h * 60 + min) * 60 + sec) * 1000 + frac;
}

// ---- bản gốc ----

export function legacyFormat(ms: number, style: ClockStyle = 'mm:ss.mmm'): string {
  const d = new Date(ms);
  const i = pad(d.getUTCMinutes());
  const s = pad(d.getUTCSeconds());
  const x = pad(d.getUTCMilliseconds(), 3);
  if (style === 'srt') return `${pad(d.getUTCHours())}:${i}:${s},${x}`;
  if (style === 'vtt') return `${pad(d.getUTCHours())}:${i}:${s}.${x}`;
  return style === 'mm:ss' ? `${i}:${s}` : `${i}:${s}.${x}`;
}

export function legacyParse(a: string): number {
  if (/^\d*:\d*\.\d*$/.test(a)) {
    const [left, frac] = a.split('.');
    const c = left.split(':');
    const v = parseInt(frac, 10) + (parseInt(c[0], 10) * 60 + parseInt(c[1], 10)) * 1000;
    return v ? v : 0;
  }
  return 0;
}
