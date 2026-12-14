/**
 * Các "giới hạn phát" áp lên danh sách rendition của video trước khi bộ chọn bitrate làm việc:
 * yêu cầu HD/UHD theo cạnh NGẮN của khung hình, và ngưỡng điểm chất lượng MOS trên/dưới
 * (ý tưởng từ getOzPlaybackRestrictions, OzMinimumSmallestDimensionRestriction và
 * OzMosThresholdRestriction của Facebook). Cách tính MOS từ dữ liệu server nằm ở bài #59.
 *
 * Bản gốc:
 *  - HD là cạnh ngắn ≥ 720, UHD là ≥ 2160 nhưng nằm sau một cờ gatekeeper: cờ tắt thì yêu cầu UHD
 *    trở thành KHÔNG giới hạn gì, chứ không lùi về HD;
 *  - lọc ra rỗng thì trả `[danh sách[cuối]]`: đúng hay sai tuỳ thứ tự danh sách đầu vào;
 *  - ngưỡng trên: giữ rendition có MOS ≤ ngưỡng, cộng một cái có MOS thấp nhất trong số vượt ngưỡng;
 *    rendition không có MOS được giữ;
 *  - ngưỡng dưới: chỉ giữ rendition có MOS > ngưỡng, rendition không có MOS bị bỏ, và nếu không còn
 *    gì thì lại lấy phần tử cuối. Video chưa có dữ liệu MOS mà bật ngưỡng dưới thì chỉ còn đúng một
 *    rendition;
 *  - cache kết quả parse trong một Map khoá bằng object rendition, không bao giờ xoá; parse hỏng
 *    (null) thì không cache, lần sau parse lại.
 * Khác bản gốc: lùi về theo một tiêu chí rõ ràng (cái tốt nhất còn có), xử lý MOS thiếu nhất quán ở
 * cả hai ngưỡng, cache bằng WeakMap và nhớ cả kết quả hỏng.
 */

export interface Rendition {
  id: string;
  width: number;
  height: number;
  bandwidth: number;
  /** Trường tuỳ chỉnh dạng chuỗi như server gửi, ví dụ "87.5". Có thể thiếu hoặc hỏng. */
  mosField?: string;
}

export type Quality = 'HD' | 'UHD' | 'AUTO';

export interface Thresholds {
  mosUpper: number;
  mosLower: number;
}

export interface Restriction {
  name: string;
  apply(list: Rendition[]): Rendition[];
}

export const HD_MIN = 720;
export const UHD_MIN = 2160;

/** Cạnh ngắn: video dọc 1080×1920 vẫn là 1080p. */
export const shortSide = (r: Rendition) => Math.min(r.width, r.height);

// ---------- Bản gốc (phỏng theo) ----------

export class LegacyMosReader {
  parses = 0;
  private cache = new Map<Rendition, number>();
  read(r: Rendition): number | null {
    const hit = this.cache.get(r);
    if (hit) return hit;
    if (r.mosField == null) return null;
    this.parses++;
    const v = Number.parseFloat(r.mosField);
    if (Number.isNaN(v)) return null; // không nhớ lần hỏng
    this.cache.set(r, v);
    return v;
  }
  get cached() {
    return this.cache.size;
  }
}

export function legacyRestrictions(quality: Quality, t: Thresholds, opts: { uhdGate: boolean; reader?: LegacyMosReader }): Restriction[] {
  const reader = opts.reader ?? new LegacyMosReader();
  const out: Restriction[] = [];
  const minSide = (min: number): Restriction => ({
    name: `cạnh ngắn ≥ ${min}`,
    apply(list) {
      if (list.length === 0) return [];
      const kept = list.filter((r) => shortSide(r) >= min);
      return kept.length > 0 ? kept : [list[list.length - 1]];
    },
  });
  if (quality === 'HD') out.push(minSide(HD_MIN));
  if (quality === 'UHD' && opts.uhdGate) out.push(minSide(UHD_MIN));
  if (t.mosUpper > 0 || t.mosLower > 0) {
    out.push({
      name: 'ngưỡng MOS',
      apply(list) {
        if (list.length === 0) return [];
        let cur = list;
        if (t.mosUpper > 0) {
          let cheapestAbove: number | null = null;
          for (const r of cur) {
            const m = reader.read(r);
            if (m != null && m > t.mosUpper && (cheapestAbove == null || cheapestAbove > m)) cheapestAbove = m;
          }
          if (cheapestAbove != null) {
            const cap = cheapestAbove;
            cur = cur.filter((r) => {
              const m = reader.read(r);
              return m == null ? true : m <= t.mosUpper || m === cap;
            });
          }
        }
        if (t.mosLower > 0) {
          const kept: Rendition[] = [];
          for (const r of cur) {
            const m = reader.read(r);
            if (m != null && m > t.mosLower) kept.push(r);
          }
          if (kept.length === 0) kept.push(cur[cur.length - 1]);
          cur = kept;
        }
        return cur;
      },
    });
  }
  return out;
}

// ---------- Bản mới ----------

export class MosReader {
  parses = 0;
  private cache = new WeakMap<Rendition, number | null>();
  read(r: Rendition): number | null {
    if (this.cache.has(r)) return this.cache.get(r) ?? null;
    let v: number | null = null;
    if (r.mosField != null) {
      this.parses++;
      const n = Number(r.mosField.trim());
      v = r.mosField.trim() !== '' && Number.isFinite(n) ? n : null;
    }
    this.cache.set(r, v); // nhớ cả kết quả hỏng
    return v;
  }
}

/** "Tốt hơn" khi lùi về: cạnh ngắn lớn hơn, rồi bandwidth lớn hơn. Không phụ thuộc thứ tự đầu vào. */
const better = (a: Rendition, b: Rendition) => shortSide(a) - shortSide(b) || a.bandwidth - b.bandwidth;
export function best(list: Rendition[]): Rendition {
  return list.reduce((acc, r) => (better(r, acc) > 0 ? r : acc));
}

export function restrictions(
  quality: Quality,
  t: Thresholds,
  opts: { uhdGate: boolean; reader?: MosReader; onNote?: (note: string) => void },
): Restriction[] {
  const reader = opts.reader ?? new MosReader();
  const out: Restriction[] = [];
  const minSide = (min: number): Restriction => ({
    name: `cạnh ngắn ≥ ${min}`,
    apply(list) {
      if (list.length === 0) return [];
      const kept = list.filter((r) => shortSide(r) >= min);
      if (kept.length > 0) return kept;
      opts.onNote?.(`Không có rendition nào đạt cạnh ngắn ${min}, lùi về cái lớn nhất`);
      return [best(list)];
    },
  });
  if (quality === 'HD') out.push(minSide(HD_MIN));
  if (quality === 'UHD') {
    if (opts.uhdGate) out.push(minSide(UHD_MIN));
    else {
      opts.onNote?.('UHD chưa bật cho tài khoản này, áp yêu cầu HD thay vì bỏ trống');
      out.push(minSide(HD_MIN));
    }
  }
  if (t.mosUpper > 0) {
    out.push({
      name: `MOS trần ${t.mosUpper}`,
      apply(list) {
        const above = list.map((r) => reader.read(r)).filter((m): m is number => m != null && m > t.mosUpper);
        if (above.length === 0) return list;
        const cap = Math.min(...above);
        return list.filter((r) => {
          const m = reader.read(r);
          return m == null || m <= t.mosUpper || m === cap;
        });
      },
    });
  }
  if (t.mosLower > 0) {
    out.push({
      name: `MOS sàn ${t.mosLower}`,
      apply(list) {
        if (list.length === 0) return [];
        const known = list.filter((r) => reader.read(r) != null);
        if (known.length === 0) return list; // chưa có dữ liệu thì không có gì để lọc
        const kept = list.filter((r) => {
          const m = reader.read(r);
          return m == null || m > t.mosLower;
        });
        if (kept.some((r) => reader.read(r) != null)) return kept;
        // mọi rendition có điểm đều dưới sàn: giữ cái điểm cao nhất, kèm những cái chưa có điểm
        const top = known.reduce((a, b) => ((reader.read(b) ?? 0) > (reader.read(a) ?? 0) ? b : a));
        opts.onNote?.(`Mọi rendition có MOS đều ≤ ${t.mosLower}, giữ cái điểm cao nhất`);
        return list.filter((r) => r === top || reader.read(r) == null);
      },
    });
  }
  return out;
}

export function applyAll(list: Rendition[], rs: Restriction[]): Rendition[] {
  return rs.reduce((cur, r) => r.apply(cur), list);
}

/** Một bộ rendition mẫu, xếp từ thấp lên cao như nhiều manifest. */
export function sampleLadder(withMos: boolean): Rendition[] {
  const rows: Array<[string, number, number, number, string]> = [
    ['360p', 640, 360, 600, '61'],
    ['480p', 854, 480, 1100, '72'],
    ['720p', 1280, 720, 2500, '84'],
    ['1080p', 1920, 1080, 4500, '91'],
    ['1440p', 2560, 1440, 8000, '94'],
  ];
  return rows.map(([id, width, height, bandwidth, mos]) => ({ id, width, height, bandwidth, mosField: withMos ? mos : undefined }));
}
