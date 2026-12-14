/**
 * Viết lại ý tưởng của `ResourceTimingsStore` + `ResourceTimingBootloaderHelper` + `HeroBootloadPerfStore` (facebook.com):
 * - ứng dụng tự ghi mỗi request của mình (lúc gửi, lúc nhận) vào một sổ có giới hạn;
 * - Resource Timing không có id request, nên ghép theo URL (thử cả bản bỏ query) và theo thời gian:
 *   request của ứng dụng phải "bao" entry (gửi trước lúc entry bắt đầu, nhận sau lúc entry xong);
 *   mỗi bản ghi chỉ ghép được một lần;
 * - cộng dồn kích thước theo nhóm (loại file, tầng tải), đếm lượt lấy từ cache khi `transferSize === 0`.
 * Sổ request và `attribute` dùng mili giây tuyệt đối (timeOrigin + performance.now()).
 */

export interface AppRequest {
  uid: string;
  uri: string;
  requestSent?: number;
  responseReceived?: number;
}

export interface RequestLog {
  start(uri: string): string;
  sent(uid: string, t: number): void;
  received(uid: string, t: number): void;
  /** URL → các bản ghi đã gửi, theo thứ tự gửi. Bản sao, ghép xong thì xoá dần được. */
  byUri(): Map<string, AppRequest[]>;
  size(): number;
}

export function createRequestLog(capacity = 1000): RequestLog {
  const records = new Map<string, AppRequest>(); // Map giữ thứ tự chèn: phần tử đầu là cũ nhất
  let idx = 1;
  return {
    start(uri) {
      const uid = `${idx++}_${uri.split('?')[0]}`;
      records.set(uid, { uid, uri });
      while (records.size > capacity) records.delete(records.keys().next().value as string);
      return uid;
    },
    sent(uid, t) {
      const r = records.get(uid);
      if (r && r.requestSent == null) r.requestSent = t;
    },
    received(uid, t) {
      const r = records.get(uid);
      if (r && r.requestSent != null && r.responseReceived == null) r.responseReceived = t;
    },
    byUri() {
      const out = new Map<string, AppRequest[]>();
      for (const r of records.values()) {
        if (r.requestSent == null) continue;
        const list = out.get(r.uri);
        if (list) list.push({ ...r });
        else out.set(r.uri, [{ ...r }]);
      }
      for (const list of out.values()) list.sort((a, b) => a.requestSent! - b.requestSent!);
      return out;
    },
    size: () => records.size,
  };
}

/** Lấy (và xoá khỏi danh sách) bản ghi đầu tiên bao được khoảng [start, end] của entry. */
export function takeMatch(byUri: Map<string, AppRequest[]>, url: string, start: number, end: number): AppRequest | null {
  let list = byUri.get(url);
  if (list == null) {
    const q = url.indexOf('?');
    if (q !== -1) list = byUri.get(url.slice(0, q));
  }
  if (list == null) return null;
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (r.requestSent != null && r.requestSent <= start && r.responseReceived != null && r.responseReceived >= end) {
      return list.splice(i, 1)[0];
    }
  }
  return null;
}

/** Phần cần dùng của PerformanceResourceTiming (thời gian tương đối timeOrigin). */
export interface TimingEntry {
  name: string;
  initiatorType: string;
  startTime: number;
  responseEnd: number;
  duration: number;
  transferSize?: number;
  encodedBodySize?: number;
  decodedBodySize?: number;
}

export interface AttributedRow {
  name: string;
  initiatorType: string;
  start: number;
  end: number;
  request: AppRequest | null;
  transferSize?: number;
  encodedBodySize?: number;
}

/** Lọc các entry trong cửa sổ (from, to), sắp theo lúc bắt đầu, ghép với sổ request. */
export function attribute(entries: TimingEntry[], byUri: Map<string, AppRequest[]>, timeOrigin: number, from: number, to?: number): AttributedRow[] {
  return entries
    .filter((e) => e.duration >= 0 && e.startTime + timeOrigin > from && (to == null || e.responseEnd + timeOrigin < to))
    .sort((a, b) => a.startTime - b.startTime)
    .map((e) => {
      const start = e.startTime + timeOrigin;
      const end = e.responseEnd + timeOrigin;
      return { name: e.name, initiatorType: e.initiatorType, start, end, request: takeMatch(byUri, e.name, start, end), transferSize: e.transferSize, encodedBodySize: e.encodedBodySize };
    });
}

export type CacheStatus = 'cache' | 'network' | 'unknown';

/**
 * Bản gốc coi `transferSize === 0` là lấy từ cache. Entry khác origin không có Timing-Allow-Origin
 * cũng có `transferSize === 0` (cùng mọi kích thước khác bằng 0), nên ở đây tách ra thành `unknown`.
 */
export function cacheStatus(e: Pick<TimingEntry, 'transferSize' | 'decodedBodySize'>): CacheStatus {
  if (typeof e.transferSize !== 'number') return 'unknown';
  if (e.transferSize > 0) return 'network';
  return (e.decodedBodySize ?? 0) > 0 ? 'cache' : 'unknown';
}

export interface Stats {
  totalCount: number;
  cacheCount: number;
  missingData: number;
  transferSize: number;
  encodedBodySize: number;
  decodedBodySize: number;
}

const emptyStats = (): Stats => ({ totalCount: 0, cacheCount: 0, missingData: 0, transferSize: 0, encodedBodySize: 0, decodedBodySize: 0 });

export interface UsedResource {
  src: string;
  type: string;
  group: string;
}

/**
 * Cộng dồn theo `used_<nhóm>` (mọi tài nguyên được dùng), `downloaded_<nhóm>` (tải xong trong cửa sổ thao tác)
 * và `inline_<nhóm>` (nhúng dạng data:, chỉ đếm độ dài). Mỗi tài nguyên được cộng vào nhóm loại, nhóm tầng và nhóm tầng_loại.
 * Cửa sổ `windowStart`/`windowEnd` dùng cùng đồng hồ với `responseEnd` của entry (tương đối timeOrigin).
 */
export function summarize(resources: UsedResource[], entriesByUrl: Map<string, TimingEntry>, windowStart: number, windowEnd: number): Map<string, Stats> {
  const out = new Map<string, Stats>();
  const get = (k: string) => {
    let s = out.get(k);
    if (!s) out.set(k, (s = emptyStats()));
    return s;
  };
  const add = (s: Stats, e: TimingEntry | undefined) => {
    if (!e || typeof e.transferSize !== 'number' || typeof e.encodedBodySize !== 'number' || typeof e.decodedBodySize !== 'number') {
      s.missingData++;
      return;
    }
    s.totalCount++;
    s.transferSize += e.transferSize;
    s.encodedBodySize += e.encodedBodySize;
    s.decodedBodySize += e.decodedBodySize;
    if (cacheStatus(e) === 'cache') s.cacheCount++;
  };
  for (const r of resources) {
    const keys = [r.type, r.group, `${r.group}_${r.type}`];
    if (r.src.startsWith('data:')) {
      for (const k of keys) {
        const s = get(`inline_${k}`);
        s.totalCount++;
        s.decodedBodySize += r.src.length;
      }
      continue;
    }
    const hash = r.src.lastIndexOf('#');
    const e = entriesByUrl.get(hash === -1 ? r.src : r.src.slice(0, hash));
    for (const k of keys) add(get(`used_${k}`), e);
    if (e && e.responseEnd >= windowStart && e.responseEnd <= windowEnd) {
      for (const k of keys) add(get(`downloaded_${k}`), e);
    }
  }
  return out;
}
