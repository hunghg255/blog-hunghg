/**
 * Viết lại ý tưởng của `TimingSegmentBuilder` + `ResourceConfiguration` (facebook.com):
 * biến một bản ghi Resource Timing (một loạt mốc thời gian phẳng) thành cây đoạn thời gian
 * kiểu "thác nước": chờ bắt đầu, chuyển hướng, DNS, kết nối, TLS, gửi request, nhận response.
 *
 * - `timingOrder` là thứ tự các mốc. Mốc nào bằng 0 hoặc không có thì bỏ, nên mốc "liền trước" và
 *   "liền sau" của một mốc tuỳ vào bản ghi (request khác origin không có Timing-Allow-Origin chỉ còn
 *   startTime, fetchStart, responseEnd...). Một phần tử là mảng thì các mốc trong đó được xếp theo giá trị.
 * - Một luật trong `timingMap` cho đầu hoặc cuối là `NEAREST`: lấy mốc có mặt liền trước (hoặc liền sau).
 * - `parent: PREVIOUS` gắn đoạn vào đoạn gần nhất kết thúc ở một mốc đứng trước điểm đầu của nó.
 * - Đoạn dài 0 bị bỏ, trừ khi luật cho `allowZeroLength`.
 * - `valueType: 'relative'` cộng thêm mốc gốc (navigationStart) để ra thời gian tuyệt đối.
 *
 * Bản gốc ghi đè `begin`/`end` của chính luật trong cấu hình dùng chung khi giải NEAREST.
 * `buildSegments` giải vào biến cục bộ; `buildSegmentsLikeOriginal` giữ hành vi đó để demo so sánh.
 */

export const NEAREST = 'NEAREST_TIMING' as const;
export const PREVIOUS = 'PREVIOUS_SEGMENT' as const;

export type Category = 'client_wait' | 'resource_wait' | 'unknown';

export interface TimingRule {
  description: string;
  begin: string;
  end: string;
  parent?: string;
  category?: Category;
  allowZeroLength?: boolean;
}

export interface TimingConfig {
  valueType: 'absolute' | 'relative';
  timingOrder?: (string | string[])[];
  timingMap: TimingRule[];
}

export interface Segment {
  description: string;
  category: Category;
  begin: number;
  end: number;
  children: Segment[];
}

export interface BuildResult {
  list: Segment[];
  map: Record<string, Segment>;
  /** Các đoạn không có cha, theo thứ tự tạo. */
  roots: Segment[];
}

export type Marks = Record<string, number | undefined>;

const present = (v: unknown): v is number => typeof v === 'number' && v > 0;

/** Thứ tự các mốc có mặt trong bản ghi này. */
export function presentOrder(marks: Marks, order: (string | string[])[] = []): string[] {
  const out: string[] = [];
  for (const item of order) {
    if (typeof item === 'string') {
      if (present(marks[item])) out.push(item);
    } else if (Array.isArray(item)) {
      const group = item.filter((k) => present(marks[k]));
      group.sort((a, b) => (marks[a] as number) - (marks[b] as number));
      out.push(...group);
    }
  }
  return out;
}

function build(marks: Marks, config: TimingConfig, origin: number, mutate: boolean): BuildResult {
  if (config.valueType === 'relative' && !origin) throw new Error('relative cần mốc gốc');
  const shift = config.valueType === 'relative' ? origin : 0;

  const order = presentOrder(marks, config.timingOrder);
  const prevOf = new Map<string, string>();
  const nextOf = new Map<string, string>();
  for (let i = 1; i < order.length; i++) {
    prevOf.set(order[i], order[i - 1]);
    nextOf.set(order[i - 1], order[i]);
  }

  const byName = new Map<string, Segment>();
  const endingAt = new Map<string, Segment>();
  /** Điểm đầu đã giải của từng luật đã tạo đoạn (để tìm cha). */
  const resolvedBegin = new Map<string, string>();
  const result: BuildResult = { list: [], map: {}, roots: [] };

  for (const rule of config.timingMap) {
    if (!rule.description) throw new Error('luật thiếu description');
    if (byName.has(rule.description)) throw new Error(`trùng description: ${rule.description}`);
    let { begin, end } = rule;
    if (begin === NEAREST) {
      if (!present(marks[end])) continue;
      const b = prevOf.get(end);
      if (!b) throw new Error(`không có mốc nào trước ${end}`);
      begin = b;
    } else if (end === NEAREST) {
      if (!present(marks[begin])) continue;
      const e = nextOf.get(begin);
      if (!e) throw new Error(`không có mốc nào sau ${begin}`);
      end = e;
    }
    if (mutate) {
      rule.begin = begin;
      rule.end = end;
    }
    const b = marks[begin];
    const e = marks[end];
    if (!present(b) || !present(e)) continue;
    if (!(e - b > 0 || rule.allowZeroLength)) continue;
    const seg: Segment = {
      description: rule.description,
      category: rule.category ?? 'unknown',
      begin: b + shift,
      end: e + shift,
      children: [],
    };
    byName.set(rule.description, seg);
    endingAt.set(end, seg);
    resolvedBegin.set(rule.description, begin);
    result.list.push(seg);
    result.map[rule.description] = seg;
  }

  const hasParent = new Set<Segment>();
  for (const rule of config.timingMap) {
    const seg = byName.get(rule.description);
    if (!seg || !rule.parent) continue;
    let parent: Segment | undefined;
    if (rule.parent === PREVIOUS) {
      let k = resolvedBegin.get(rule.description) as string;
      while (!endingAt.has(k) && prevOf.has(k)) k = prevOf.get(k) as string;
      parent = endingAt.get(k);
    } else {
      parent = byName.get(rule.parent);
      if (!parent) throw new Error(`không có đoạn cha ${rule.parent}`);
    }
    if (parent && parent !== seg) {
      parent.children.push(seg);
      hasParent.add(seg);
    }
  }
  result.roots = result.list.filter((s) => !hasParent.has(s));
  return result;
}

/** Dựng cây đoạn, không động vào cấu hình. */
export function buildSegments(marks: Marks, config: TimingConfig, origin = 0): BuildResult {
  return build(marks, config, origin, false);
}

/** Như bản gốc: giải NEAREST xong thì ghi đè luôn vào luật của cấu hình. */
export function buildSegmentsLikeOriginal(marks: Marks, config: TimingConfig, origin = 0): BuildResult {
  return build(marks, config, origin, true);
}

/** Bản sao sâu của một cấu hình, để thử bản gốc mà không làm bẩn bản dùng chung. */
export function cloneConfig(c: TimingConfig): TimingConfig {
  return {
    valueType: c.valueType,
    timingOrder: c.timingOrder?.map((x) => (Array.isArray(x) ? [...x] : x)),
    timingMap: c.timingMap.map((r) => ({ ...r })),
  };
}

/** Cấu hình cho một bản ghi Resource Timing, theo `ResourceConfiguration`. */
export const RESOURCE_CONFIG: TimingConfig = {
  valueType: 'relative',
  timingOrder: [
    'startTime',
    'redirectStart',
    'redirectEnd',
    'fetchStart',
    'domainLookupStart',
    'domainLookupEnd',
    'connectStart',
    'secureConnectionStart',
    'connectEnd',
    'requestStart',
    'responseStart',
    'responseEnd',
  ],
  timingMap: [
    { description: 'wait_for_start', begin: 'startTime', end: NEAREST, category: 'client_wait' },
    { description: 'redirect', begin: 'redirectStart', end: NEAREST, parent: PREVIOUS, category: 'resource_wait' },
    { description: 'wait_for_fetch', begin: NEAREST, end: 'fetchStart', parent: PREVIOUS, category: 'client_wait' },
    { description: 'app_cache', begin: 'fetchStart', end: NEAREST, parent: PREVIOUS, category: 'client_wait' },
    { description: 'domain_lookup', begin: 'domainLookupStart', end: 'domainLookupEnd', parent: PREVIOUS, category: 'resource_wait' },
    { description: 'wait_for_connect', begin: NEAREST, end: 'connectStart', parent: PREVIOUS, category: 'client_wait' },
    { description: 'connect', begin: 'connectStart', end: NEAREST, parent: PREVIOUS, category: 'resource_wait' },
    { description: 'secure_connection', begin: 'secureConnectionStart', end: NEAREST, parent: PREVIOUS, category: 'resource_wait' },
    { description: 'wait_for_request', begin: NEAREST, end: 'requestStart', parent: PREVIOUS, category: 'client_wait' },
    { description: 'request_resource', begin: 'requestStart', end: NEAREST, parent: PREVIOUS, category: 'resource_wait' },
    { description: 'response_resource', begin: 'responseStart', end: 'responseEnd', parent: PREVIOUS, category: 'resource_wait' },
  ],
};

const RESOURCE_KEYS = [
  'startTime',
  'redirectStart',
  'redirectEnd',
  'fetchStart',
  'domainLookupStart',
  'domainLookupEnd',
  'connectStart',
  'secureConnectionStart',
  'connectEnd',
  'requestStart',
  'responseStart',
  'responseEnd',
] as const;

/** Lấy các mốc từ một PerformanceResourceTiming (hoặc object có cùng trường). */
export function marksFromEntry(entry: Partial<Record<(typeof RESOURCE_KEYS)[number], number>>): Marks {
  const m: Marks = {};
  for (const k of RESOURCE_KEYS) m[k] = entry[k];
  return m;
}

/** Duyệt cây theo chiều sâu, kèm độ sâu, để vẽ thác nước. */
export function flatten(roots: Segment[], depth = 0, out: { seg: Segment; depth: number }[] = []) {
  for (const s of roots) {
    out.push({ seg: s, depth });
    flatten(s.children, depth + 1, out);
  }
  return out;
}
