/**
 * Cắt chữ cho vừa N dòng và thêm "…", với nội dung có nhiều nút chữ (chữ thường xen link, tên người),
 * bằng tìm nhị phân trên chiều cao đo được.
 *
 * - Đo cả khối; vừa thì thôi.
 * - Bắt đầu từ nút chữ cuối: tìm nhị phân số từ lớn nhất `k` sao cho `k từ đầu + "…"` còn vừa. Có ít
 *   nhất một từ thì dừng.
 * - Không vừa nổi một từ thì cắt theo ký tự trong từ đầu tiên của nút đó.
 * - Vẫn không vừa thì xoá trắng nút này và lùi sang nút trước.
 * - "Vừa" nghĩa là chiều cao ≤ giới hạn + 1 px, để chịu sai số làm tròn.
 * - Mỗi lần thử phải ghi chữ vào DOM rồi đọc chiều cao, nên số lần đo (`probes`) là chi phí thật:
 *   khoảng log2(số từ) lần cho mỗi nút.
 * - Bản gốc chỉ thử cắt ký tự tới `độ dài từ - 3`, nên từ đầu ngắn hơn 4 ký tự không bao giờ được cắt
 *   ký tự: nút đó bị xoá trắng luôn. Ở đây thử đủ mọi độ dài; `legacyCharRange: true` giữ cách gốc.
 * - Bản gốc tách từ theo từng ký tự trắng, nên nút bắt đầu bằng dấu cách cho ra một "từ" rỗng: giữ một
 *   từ rỗng + "…" đã được tính là thành công. Ở đây bỏ từ rỗng và giữ khoảng trắng đầu nút.
 *
 * Ý tưởng từ LitestandEllipsis của Facebook. Đây là bản viết lại.
 */

export const ELLIPSIS = '…';

export interface FitOptions {
  tolerance?: number;
  legacyCharRange?: boolean;
}

export interface FitResult {
  segments: string[];
  probes: number;
  truncated: boolean;
}

/** Chỉ số lớn nhất i trong [lo, hi) mà f(i) ≤ target; -1 nếu không có (f phải tăng dần). */
export function lastFitting(f: (i: number) => number, target: number, lo: number, hi: number): number {
  let a = lo,
    b = hi;
  while (a < b) {
    const m = (a + b) >> 1;
    if (f(m) <= target) a = m + 1;
    else b = m;
  }
  return a - 1 >= lo ? a - 1 : -1;
}

export function fitEllipsis(segments: string[], measure: (segs: string[]) => number, maxHeight: number, o: FitOptions = {}): FitResult {
  const segs = segments.slice();
  let probes = 0;
  const probe = () => {
    probes++;
    return measure(segs);
  };
  if (probe() <= maxHeight) return { segments: segs, probes, truncated: false };
  const target = maxHeight + (o.tolerance ?? 1);
  for (let g = segs.length - 1; g >= 0; g--) {
    const lead = /^\s*/.exec(segments[g])![0];
    const words = segments[g].split(/\s+/).filter(Boolean);
    const byWords = (k: number) => {
      let s = lead + words.slice(0, k).join(' ') + ELLIPSIS;
      if (g === 0) s = s.trimStart();
      return s;
    };
    const k = lastFitting(
      (n) => {
        segs[g] = byWords(n);
        return probe();
      },
      target,
      0,
      words.length,
    );
    if (k > 0) {
      segs[g] = byWords(k);
      return { segments: segs, probes, truncated: true };
    }
    const w0 = words[0] ?? '';
    const byChars = (c: number) => {
      let s = lead + w0.slice(0, c).trimEnd() + ELLIPSIS;
      if (g === 0) s = s.trimStart();
      return s;
    };
    const hiC = o.legacyCharRange ? w0.length - ELLIPSIS.length - 2 : w0.length;
    const c = lastFitting(
      (n) => {
        segs[g] = byChars(n);
        return probe();
      },
      target,
      0,
      Math.max(0, hiC),
    );
    if (c > -1) {
      segs[g] = byChars(c);
      return { segments: segs, probes, truncated: true };
    }
    segs[g] = '';
  }
  return { segments: segs, probes, truncated: true };
}

/** Bộ đo giả cho test và demo không có DOM: xuống dòng theo từ, `perLine` ký tự một dòng. */
export function monoMeasure(perLine: number, lineHeight = 20) {
  return (segs: string[]) => {
    const words = segs.join('').split(/(\s+)/).filter((w) => w && !/^\s+$/.test(w));
    let lines = 0,
      col = 0;
    for (const w of words) {
      let len = w.length;
      if (col > 0 && col + 1 + len <= perLine) {
        col += 1 + len;
        continue;
      }
      if (col > 0) lines++;
      col = 0;
      while (len > perLine) {
        lines++;
        len -= perLine;
      }
      col = len;
    }
    if (col > 0) lines++;
    return lines * lineHeight;
  };
}
