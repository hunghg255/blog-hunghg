---
title: 'Học từ Facebook #223: Biến một bản ghi Resource Timing thành cây đoạn thời gian bằng một bảng luật'
description: 'Mỗi bản ghi Resource Timing là một loạt mốc phẳng: startTime, fetchStart, connectStart, responseEnd... TimingSegmentBuilder của facebook.com dùng một bảng luật để biến chúng thành các đoạn "chờ" và "mạng" lồng nhau, với hai từ khoá NEAREST_TIMING và PREVIOUS_SEGMENT để chịu được mốc vắng mặt. Bài này đọc nó, chỉ ra chỗ bảng luật dùng chung bị ghi đè sau lần giải đầu tiên, rồi viết lại.'
date: '2026-12-15T12:50'
series: facebook
seriesOrder: 223
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-resource-timing-segment-tree.png
tags: ['facebook', 'performance', 'resource-timing', 'tracing', 'javascript']
---

`performance.getEntriesByType('resource')` cho mỗi file đã tải một object với khoảng mười hai mốc thời gian. Muốn vẽ thành thác nước như tab Network của DevTools thì phải ghép từng cặp mốc thành một đoạn: DNS là `domainLookupStart → domainLookupEnd`, kết nối là `connectStart → connectEnd`, và các khoảng chờ ở giữa. Rắc rối là nhiều mốc có thể bằng 0: kết nối được dùng lại thì không có DNS hay kết nối, không chuyển hướng thì không có `redirectStart`, file khác origin không có header `Timing-Allow-Origin` thì chỉ còn `startTime`, `fetchStart` và `responseEnd`.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), việc này nằm ở `TimingSegmentBuilder` cùng bảng luật `ResourceConfiguration`. `AdsArtilleryScenarioLoggerUtils` dùng chúng để ghi thời gian tải từng file JS, CSS của trang quảng cáo vào một trace của Artillery (hệ thống đo hiệu năng nội bộ), qua `ArtilleryTraceMigrationWrapper.timingSegmentBuilder`.

> [!TIP]
> **Tóm tắt**
> - Bảng luật có hai phần: `timingOrder` (thứ tự các mốc) và `timingMap` (mỗi luật: tên đoạn, mốc đầu, mốc cuối, đoạn cha, loại).
> - Mốc nào không phải số dương thì bỏ khỏi thứ tự. Nhờ vậy "mốc liền trước" và "mốc liền sau" của một mốc tuỳ theo từng bản ghi.
> - `NEAREST_TIMING` ở đầu hay cuối luật nghĩa là "mốc có mặt liền trước (hoặc liền sau)". `PREVIOUS_SEGMENT` ở chỗ cha nghĩa là "đoạn gần nhất kết thúc ở một mốc đứng trước điểm đầu của tôi".
> - Đoạn dài 0 bị bỏ, trừ khi luật cho `allowZeroLength`. `RELATIVE_TIME` cộng thêm `navigationStart` để ra thời gian tuyệt đối.
> - Bản gốc giải `NEAREST_TIMING` bằng cách ghi đè vào chính luật trong `ResourceConfiguration`, một object dùng chung cho mọi bản ghi; từ bản ghi thứ hai, các luật đã bị "đóng cứng" theo bản ghi đầu.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/timing-segments" title="Demo timing segments" loading="lazy" style="height: 720px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/timing-segments" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/timingSegments.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/timingSegments.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có ba bản ghi viết tay. Bản ghi một là ảnh có chuyển hướng qua HTTPS, đủ mốc: mười đoạn lồng nhau thành một chuỗi, mỗi đoạn là con của đoạn trước. Bản ghi hai dùng lại kết nối: DNS và kết nối dài 0 nên bị bỏ, còn năm đoạn. Bản ghi ba là font khác origin không có `Timing-Allow-Origin`: chỉ còn một đoạn `app_cache` dài 190 ms, gom cả thời gian mạng. Bật "Dùng chung cấu hình như bản gốc": bản ghi hai còn ba đoạn, bản ghi ba không còn đoạn nào, và dòng vàng cuối liệt kê các luật đã bị ghi đè sau bản ghi đầu.

## Facebook làm thế nào?

```js
// ResourceConfiguration (rút gọn)
{
  valueType: RELATIVE_TIME,
  timingOrder: ['startTime', 'redirectStart', 'redirectEnd', 'fetchStart', 'domainLookupStart', 'domainLookupEnd',
                'connectStart', 'secureConnectionStart', 'connectEnd', 'requestStart', 'responseStart', 'responseEnd'],
  timingMap: [
    { description: 'wait_for_start',    begin: 'startTime',             end: NEAREST_TIMING,                            category: CLIENT_WAIT },
    { description: 'redirect',          begin: 'redirectStart',         end: NEAREST_TIMING,  parent: PREVIOUS_SEGMENT, category: RESOURCE_WAIT },
    { description: 'wait_for_fetch',    begin: NEAREST_TIMING,          end: 'fetchStart',    parent: PREVIOUS_SEGMENT, category: CLIENT_WAIT },
    { description: 'app_cache',         begin: 'fetchStart',            end: NEAREST_TIMING,  parent: PREVIOUS_SEGMENT, category: CLIENT_WAIT },
    { description: 'domain_lookup',     begin: 'domainLookupStart',     end: 'domainLookupEnd', parent: PREVIOUS_SEGMENT, category: RESOURCE_WAIT },
    { description: 'wait_for_connect',  begin: NEAREST_TIMING,          end: 'connectStart',  parent: PREVIOUS_SEGMENT, category: CLIENT_WAIT },
    { description: 'connect',           begin: 'connectStart',          end: NEAREST_TIMING,  parent: PREVIOUS_SEGMENT, category: RESOURCE_WAIT },
    { description: 'secure_connection', begin: 'secureConnectionStart', end: NEAREST_TIMING,  parent: PREVIOUS_SEGMENT, category: RESOURCE_WAIT },
    { description: 'wait_for_request',  begin: NEAREST_TIMING,          end: 'requestStart',  parent: PREVIOUS_SEGMENT, category: CLIENT_WAIT },
    { description: 'request_resource',  begin: 'requestStart',          end: NEAREST_TIMING,  parent: PREVIOUS_SEGMENT, category: RESOURCE_WAIT },
    { description: 'response_resource', begin: 'responseStart',         end: 'responseEnd',   parent: PREVIOUS_SEGMENT, category: RESOURCE_WAIT },
  ],
}
```

```js
// TimingSegmentBuilder.build (rút gọn)
const present = (v) => typeof v === 'number' && v > 0;

build(trace, marks, config) {
  const shift = config.valueType === RELATIVE_TIME ? performance.timing.navigationStart : 0;
  const prev = {}, next = {}, byName = {}, endingAt = {}, out = { list: [], map: {} };

  // 1. thứ tự các mốc có mặt; phần tử là mảng thì xếp nhóm đó theo giá trị
  const order = config.timingOrder.reduce((acc, item) => {
    if (typeof item === 'string') present(marks[item]) && acc.push(item);
    else if (Array.isArray(item)) acc.push(...item.filter((k) => present(marks[k])).sort((a, b) => marks[a] - marks[b]));
    return acc;
  }, []);
  for (let i = 1; i < order.length; i++) { prev[order[i]] = order[i - 1]; next[order[i - 1]] = order[i]; }

  // 2. tạo đoạn
  config.timingMap.forEach((rule) => {
    if (rule.begin === NEAREST_TIMING) {
      if (!present(marks[rule.end])) return;
      rule.begin = prev[rule.end];               // ghi đè vào luật của cấu hình
    } else if (rule.end === NEAREST_TIMING) {
      if (!present(marks[rule.begin])) return;
      rule.end = next[rule.begin];
    }
    const b = marks[rule.begin], e = marks[rule.end];
    if (b > 0 && e > 0 && (e - b > 0 || rule.allowZeroLength)) {
      const seg = trace.createSegment({ description: rule.description, category: rule.category, begin: b + shift, end: e + shift });
      byName[rule.description] = endingAt[rule.end] = seg;
      out.list.push(seg); out.map[rule.description] = seg;
    }
  });

  // 3. gắn cha
  config.timingMap.forEach((rule) => {
    const seg = byName[rule.description];
    if (!seg || !rule.parent) return;
    if (rule.parent === PREVIOUS_SEGMENT) {
      let k = rule.begin;
      while (!endingAt[k] && prev[k]) k = prev[k];
      endingAt[k] && endingAt[k].appendChild(seg);
    } else byName[rule.parent].appendChild(seg);
  });
  return out;
}
```

Người gọi, cho mỗi file JS, CSS đã tải kể từ một mốc:

```js
// AdsArtilleryScenarioLoggerUtils (rút gọn)
performance.getEntriesByType('resource')
  .filter((e) => e.startTime >= since - navigationStart && isStaticResource(e))
  .forEach((entry) => {
    const seq = trace.createSequence({ description: hash + '_' + type /* ... */ });
    ArtilleryTraceMigrationWrapper.timingSegmentBuilder(trace, entry, ResourceConfiguration)
      .list.forEach((s) => seq.addSegment(s));
  });
```

## Bên trong: mốc vắng mặt, mốc liền kề, đoạn cha

**Đoạn "chờ" là phần bù.** Ngoài các đoạn có tên rõ (DNS, kết nối, request, response), bảng luật có các đoạn `wait_for_*` lấp khoảng giữa hai mốc liên tiếp: từ lúc trình duyệt phát hiện file tới lúc bắt đầu lấy (`wait_for_start`), từ lúc có kết nối tới lúc gửi request (`wait_for_request`)... Gắn loại `CLIENT_WAIT` cho chúng, `RESOURCE_WAIT` cho phần mạng, thì cộng theo loại sẽ biết bao nhiêu thời gian nằm ở phía trình duyệt, bao nhiêu nằm ở mạng.

**`NEAREST_TIMING` cho phép bảng luật không biết trước mốc nào có mặt.** Đoạn `connect` khai `begin: 'connectStart', end: NEAREST_TIMING`. Với HTTPS, mốc liền sau `connectStart` là `secureConnectionStart`, nên `connect` là phần TCP và `secure_connection` là phần TLS. Với HTTP thường, `secureConnectionStart` bằng 0 nên bị bỏ khỏi thứ tự, và `connect` tự kéo tới `connectEnd`. Một bảng luật phục vụ cả hai trường hợp.

**Mốc bằng 0 thì biến mất.** Đặc tả Resource Timing đặt nhiều mốc về 0 khi không áp dụng (không chuyển hướng) hoặc khi không được phép đo (khác origin, không có `Timing-Allow-Origin`). `present` lọc chúng ra, nên chúng không bao giờ là mốc liền kề của ai.

**`PREVIOUS_SEGMENT` dựng cây.** Từ điểm đầu của đoạn, đi lùi theo thứ tự các mốc cho tới khi gặp một mốc có đoạn kết thúc ở đó; đoạn đó là cha. Với bảng luật này, mỗi đoạn bắt đầu đúng ở chỗ đoạn trước kết thúc, nên cây thành một chuỗi sâu mười tầng. Tôi đoán Artillery dùng quan hệ cha con để tính "đường găng" (critical path): đoạn con chỉ bắt đầu được khi đoạn cha xong.

**`RELATIVE_TIME`.** Các mốc của Resource Timing tính từ lúc bắt đầu điều hướng (mili giây, có phần thập phân). Cộng `performance.timing.navigationStart` để ra thời gian tuyệt đối, cùng hệ với các đoạn khác trong trace.

## Viết lại

::: spoiler `src/lib/timingSegments.ts`: dựng cây đoạn từ mốc phẳng, không ghi đè cấu hình

```ts /**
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
```

:::

## Đi qua code

- **`presentOrder`** là bước 1: lọc mốc có mặt, xếp nhóm mảng theo giá trị.
- **`build`** giải `NEAREST` vào biến cục bộ `begin`, `end`; chỉ khi `mutate` bật (dùng bởi `buildSegmentsLikeOriginal`) mới ghi lại vào luật như bản gốc. `resolvedBegin` lưu điểm đầu đã giải để bước gắn cha dùng.
- **Đoạn** là object thường có `children`, thay cho `trace.createSegment` và `appendChild` của Artillery. `roots` là các đoạn không có cha, để vẽ.
- **`RESOURCE_CONFIG`** chép bảng luật `ResourceConfiguration`; **`marksFromEntry`** lấy mười hai mốc từ một `PerformanceResourceTiming`.
- **`cloneConfig`** để thử bản gốc trên một bản sao, và **`flatten`** duyệt cây theo chiều sâu kèm độ sâu cho demo.
- Bỏ: các `invariant` về cấu hình thiếu trường, thay bằng `throw` cho vài trường hợp chính (thiếu tên, trùng tên, `NEAREST` không có mốc kề, cha không tồn tại).

## Tại sao không làm cách khác?

**Tại sao không viết thẳng mười một phép trừ?** Được, và nhiều thư viện làm vậy. Nhưng mỗi phép trừ phải tự xử lý mốc bằng 0, và mỗi loại nguồn (Navigation Timing, Resource Timing, mốc tự đặt của ứng dụng) cần một bộ phép trừ riêng. Bảng luật tách "mốc nào nối với mốc nào" ra khỏi phần xử lý chung; cùng `TimingSegmentBuilder` có thể dùng cho bảng luật khác.

**Tại sao không dùng `PerformanceObserver` và các thuộc tính có sẵn như `duration`?** `duration` chỉ cho tổng. Muốn biết thời gian nằm ở DNS, TLS hay máy chủ (thời gian tới byte đầu là `responseStart − requestStart`) thì vẫn phải trừ từng cặp.

**Tại sao cây mà không phải danh sách?** Hệ thống trace nhận đoạn có cha con, để gộp và tính toán chung với các đoạn khác của trang. Với bảng luật này cây thật ra là một chuỗi, nên danh sách cũng đủ; cấu trúc cây có ích khi bảng luật có đoạn bao nhiều đoạn con (ví dụ một đoạn "network" bao cả DNS, kết nối, request).

## Edge case và cạm bẫy

- **Cấu hình dùng chung bị ghi đè.** `ResourceConfiguration` là một object của module, truyền cho `build` với mỗi file trong vòng lặp. Bản ghi đầu tiên có `connectStart` sẽ biến luật `connect` thành `connectStart → secureConnectionStart` (nếu là HTTPS) vĩnh viễn; bản ghi HTTP sau đó có `secureConnectionStart = 0`, nên đoạn `connect` biến mất. Tương tự, bản ghi đầu có chuyển hướng làm `wait_for_start` thành `startTime → redirectStart`, và mọi bản ghi sau không chuyển hướng mất đoạn này. Đọc code thì thấy rõ như vậy; tôi không có trace thật để xác nhận ảnh hưởng.
- **Hai luật cho cùng một khoảng.** Khi không có chuyển hướng, `wait_for_start` (`startTime → mốc liền sau`) và `wait_for_fetch` (`mốc liền trước → fetchStart`) cùng thành `startTime → fetchStart`. Bản ghi hai trong demo cho thấy hai đoạn trùng nhau. Cộng theo loại sẽ đếm khoảng đó hai lần.
- **File khác origin dồn hết vào `app_cache`.** Không có `Timing-Allow-Origin`, mốc liền sau `fetchStart` là `responseEnd`, nên `app_cache` (vốn để chỉ thời gian kiểm tra cache) chứa cả thời gian mạng. Nếu tổng hợp theo tên đoạn, đánh dấu riêng những bản ghi chỉ có ba mốc.
- **Mốc đúng bằng 0.** `present` đòi số dương. Một file bắt đầu tải đúng lúc `startTime = 0` sẽ bị coi là không có mốc. Với Resource Timing điều này hầu như không xảy ra, nhưng với mốc tự đặt thì có thể.
- **Thứ tự tạo đoạn quyết định đoạn cha.** `endingAt[mốc]` giữ đoạn **cuối cùng** kết thúc ở mốc đó. Ở bản ghi hai, `wait_for_request` nhận `wait_for_fetch` làm cha chứ không phải `wait_for_start`, chỉ vì `wait_for_fetch` được tạo sau.
- **`navigationStart` đã cũ.** `performance.timing` bị đánh dấu lỗi thời; dùng `performance.timeOrigin` thay thế. Hai giá trị gần như bằng nhau nhưng `timeOrigin` có phần thập phân.

## Dùng trong dự án

```ts
import { RESOURCE_CONFIG, buildSegments, marksFromEntry } from './timingSegments';

new PerformanceObserver((list) => {
  for (const entry of list.getEntries() as PerformanceResourceTiming[]) {
    const { list: segs } = buildSegments(marksFromEntry(entry), RESOURCE_CONFIG, performance.timeOrigin);
    const network = segs.filter((s) => s.category === 'resource_wait').reduce((t, s) => t + s.end - s.begin, 0);
    if (network > 500) report(entry.name, segs);
  }
}).observe({ type: 'resource', buffered: true });
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { NEAREST, PREVIOUS, RESOURCE_CONFIG, buildSegments, buildSegmentsLikeOriginal, cloneConfig, presentOrder } from './timingSegments';

const abs = { ...RESOURCE_CONFIG, valueType: 'absolute' as const };
const https = { startTime: 100, fetchStart: 101, domainLookupStart: 102, domainLookupEnd: 110, connectStart: 110, secureConnectionStart: 120, connectEnd: 150, requestStart: 151, responseStart: 200, responseEnd: 260 };
const http = { startTime: 300, fetchStart: 301, domainLookupStart: 302, domainLookupEnd: 310, connectStart: 310, connectEnd: 340, requestStart: 341, responseStart: 390, responseEnd: 400 };

describe('timingSegments', () => {
  it('bỏ mốc không phải số dương và xếp nhóm theo giá trị', () => {
    expect(presentOrder({ a: 3, b: 0, c: 1, d: 2 }, ['a', 'b', ['d', 'c']])).toEqual(['a', 'c', 'd']);
  });

  it('NEAREST tách TCP và TLS khi có HTTPS, gộp khi không', () => {
    expect(buildSegments(https, abs).map.connect).toMatchObject({ begin: 110, end: 120 });
    expect(buildSegments(https, abs).map.secure_connection).toMatchObject({ begin: 120, end: 150 });
    expect(buildSegments(http, abs).map.connect).toMatchObject({ begin: 310, end: 340 });
  });

  it('đoạn dài 0 bị bỏ, trừ khi allowZeroLength', () => {
    const cfg = { valueType: 'absolute' as const, timingOrder: ['a', 'b'], timingMap: [{ description: 'x', begin: 'a', end: 'b' }] };
    expect(buildSegments({ a: 5, b: 5 }, cfg).list).toHaveLength(0);
    expect(buildSegments({ a: 5, b: 5 }, { ...cfg, timingMap: [{ ...cfg.timingMap[0], allowZeroLength: true }] }).list).toHaveLength(1);
  });

  it('PREVIOUS_SEGMENT gắn vào đoạn kết thúc ở mốc gần nhất phía trước', () => {
    const cfg = {
      valueType: 'absolute' as const,
      timingOrder: ['a', 'b', 'c', 'd'],
      timingMap: [
        { description: 'first', begin: 'a', end: 'b' },
        { description: 'second', begin: 'c', end: NEAREST, parent: PREVIOUS },
      ],
    };
    const r = buildSegments({ a: 1, b: 2, c: 3, d: 4 }, cfg);
    expect(r.map.first.children.map((s) => s.description)).toEqual(['second']);
    expect(r.roots.map((s) => s.description)).toEqual(['first']);
  });

  it('relative cộng mốc gốc', () => {
    expect(buildSegments(https, RESOURCE_CONFIG, 1000).map.response_resource).toMatchObject({ begin: 1200, end: 1260 });
  });

  it('bản gốc ghi đè cấu hình dùng chung: bản ghi sau mất đoạn', () => {
    const shared = { ...cloneConfig(RESOURCE_CONFIG), valueType: 'absolute' as const };
    buildSegmentsLikeOriginal(https, shared);
    expect(shared.timingMap.find((r) => r.description === 'connect')!.end).toBe('secureConnectionStart');
    expect(buildSegmentsLikeOriginal(http, shared).map.connect).toBeUndefined();
    expect(buildSegments(http, abs).map.connect).toBeDefined();
    expect(RESOURCE_CONFIG.timingMap.find((r) => r.description === 'connect')!.end).toBe(NEAREST);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Resource Timing Level 2.** Đặc tả các mốc trong bài; thêm `workerStart`, `transferSize`, `encodedBodySize`, và quy định mốc nào bằng 0 khi không có `Timing-Allow-Origin`.
- **Server-Timing.** Máy chủ gửi thêm các đoạn của riêng nó (`db;dur=53`) qua header; trình duyệt đưa vào `entry.serverTiming`. Bảng luật có thể ghép chúng như mốc tự đặt.
- **OpenTelemetry Web (`@opentelemetry/instrumentation-document-load`, `-fetch`).** Biến Resource Timing thành span có sự kiện cho từng mốc, kèm bảng chuyển mốc thành sự kiện rất giống ý `timingMap`.
- **DevTools Network, WebPageTest.** Các thanh "Queueing, Stalled, DNS Lookup, Initial connection, SSL, Waiting (TTFB), Content Download" là cùng các cặp mốc.
- Trong series: [#177 ghép Resource Timing với request của ứng dụng](/blogs/facebook-resource-timing-match).

---

Bài này thuộc series **[Học từ mã nguồn Facebook](/series/facebook)** (326 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Phần 1*

- [Mở đầu: cách đọc code minify của Facebook](/blogs/learn-from-facebook-source-code)
- [#1 Dùng chung IntersectionObserver + infinite scroll](/blogs/facebook-shared-intersection-observer)
- [#2 useViewportDuration: đo thời gian thực sự được xem](/blogs/facebook-use-viewport-duration)
- [#3 Preload code + data khi hover](/blogs/facebook-preload-on-hover)
- [#4 Toast manager với external store](/blogs/facebook-toast-manager)
- [#5 Network status + heartbeat backoff](/blogs/facebook-network-status-heartbeat)
- [#6 ErrorGuard: bắt lỗi theo ngữ cảnh](/blogs/facebook-error-guard)
- [#7 Banzai: gom log theo lô + sendBeacon](/blogs/facebook-batch-logger)
- [#8 Focus trap + Esc theo layer](/blogs/facebook-focus-trap)

*Phần 2*

- [#9 Mẹo calc(… * 9999): container query, line-clamp, mũi tên carousel bằng CSS](/blogs/facebook-css-9999-trick)
- [#10 Thanh cuộn tuỳ biến bằng CSS 3D](/blogs/facebook-css-3d-scrollbar)
- [#11 Modal cuộn bằng window, giữ vị trí trang nền](/blogs/facebook-document-scroll-modal)
- [#12 Popover, tooltip group và hovercard](/blogs/facebook-popover-tooltip)
- [#13 Primitive Pressable + focus-visible](/blogs/facebook-pressable)
- [#14 Tab "Xem thêm" + sticky header bằng IntersectionObserver](/blogs/facebook-priority-tabs-sticky-header)
- [#15 Avatar khoét mask, gradient Messenger, skeleton steps()](/blogs/facebook-visual-tricks)
- [#16 Khung chat không giật](/blogs/facebook-chat-scroller)
- [#17 Thuật toán chọn bố cục collage ảnh](/blogs/facebook-photo-collage-layout)
- [#18 Keep-alive tab trong SPA](/blogs/facebook-keep-alive-tabs)
- [#19 Tự đo Visual Completion & interaction tracing](/blogs/facebook-visual-completion)
- [#20 Router SPA bền bỉ & tải chunk có retry](/blogs/facebook-spa-router-resilient-loading)

*Phần 3*

- [#21 Smart Compose: gợi ý chữ mờ khi gõ](/blogs/facebook-smart-compose-ghost-text)
- [#22 MQTT ngay trong trình duyệt, tự chuyển sang long-poll](/blogs/facebook-mqtt-in-browser)
- [#23 Đo thời gian dùng bằng bitmap 64 giây](/blogs/facebook-time-spent-bitmap)
- [#24 Bảng reaction nhấn giữ rồi trượt](/blogs/facebook-reaction-press-slide)
- [#25 Tìm kiếm gấp dấu, phiên âm và highlight đầu từ](/blogs/facebook-search-diacritics-tokenize)
- [#26 Ring buffer biết trace nào đã mất log](/blogs/facebook-trace-ring-buffer)
- [#27 Engine animation JS: một vòng rAF và solver cubic-bezier](/blogs/facebook-keyframes-loop-cubic-bezier)
- [#28 Bootloader: bitmap tài nguyên đã tải, chỉ reload khi cần](/blogs/facebook-bootloader-bitmap-consistency)
- [#29 Nhận biết click do screen reader tạo ra](/blogs/facebook-virtual-cursor-detection)
- [#30 Tải trước feed theo chất lượng mạng, đoán hạng thiết bị](/blogs/facebook-network-aware-prefetch)
- [#31 Hàng đợi gửi tin chat giữ đúng thứ tự](/blogs/facebook-ordered-send-queue)
- [#32 Gộp lời gọi API trong cùng một tick](/blogs/facebook-api-batcher)
- [#33 Resize ảnh trong pool Web Worker](/blogs/facebook-jpeg-resize-worker-pool)
- [#34 Crop ảnh theo nhiều khuôn mặt](/blogs/facebook-face-aware-crop)
- [#35 Kéo-thả sắp xếp và vùng thả file không nhấp nháy](/blogs/facebook-flicker-free-drag-drop)
- [#36 Tiện ích UI: fade-out, sticky event, hàm huỷ được](/blogs/facebook-ui-utility-hooks)
- [#37 Hạ tầng nhỏ: cookie, hash lỗi, prefetch khi chuột dừng](/blogs/facebook-small-infra-cookie-hash-idle)

*Phần 4–6*

- [#38 Đồng bộ tin nhắn: phát hiện lỗ seqID và fetch bù theo tầng](/blogs/facebook-messenger-sync-seqid-gaps)
- [#39 OTID: ID tin nhắn kiểu Snowflake sinh ở client](/blogs/facebook-otid-client-snowflake)
- [#40 QPL: lấy mẫu từ lúc bắt đầu, đo RTT gửi tin đầu-cuối](/blogs/facebook-qpl-send-rtt)
- [#41 Bộ điều phối request bảy chế độ gộp và chống trùng](/blogs/facebook-request-dispatcher-modes)
- [#42 Thread list theo mốc thời gian, cookie presence có version](/blogs/facebook-threadlist-ranged-presence)
- [#43 Composer dạng plugin: reducer, dirty checker, chuỗi kiểm tra](/blogs/facebook-plugin-composer)
- [#44 Thanh toán bất đồng bộ: subscribe trước, poll dự phòng](/blogs/facebook-async-checkout)
- [#45 Validate số thẻ: sửa lỗi gõ, dải BIN, Luhn](/blogs/facebook-card-validation)
- [#46 Lịch chọn khoảng ngày: bo góc dải chọn, phím đủ bộ, RTL](/blogs/facebook-range-calendar-a11y)
- [#47 Giờ mở cửa theo tuần: qua đêm, gộp khoảng, phần bù](/blogs/facebook-weekly-hours-intervals)
- [#48 Tiến độ đăng realtime: giữ event chờ snapshot, watchdog](/blogs/facebook-realtime-publish-snapshot)
- [#49 Tiền tệ theo đơn vị nhỏ nhất và ô nhập tiền](/blogs/facebook-currency-minor-units)
- [#50 Sửa hàng loạt Empty/Uniform/Mixed, seen/read bằng 2 bit](/blogs/facebook-bulk-edit-seen-bits)
- [#51 Phát hiện script lạ hook vào hàm native](/blogs/facebook-native-hook-detection)
- [#52 localStorage tự dọn khi đầy quota](/blogs/facebook-quota-aware-storage)
- [#53 Cache tuyến do server phân giải, chờ sẵn promise](/blogs/facebook-route-cache-prefetch)
- [#54 Lưới phím mũi tên 2D và focus không làm cuộn trang](/blogs/facebook-focus-table-grid)
- [#55 Tách emoji bằng máy trạng thái](/blogs/facebook-emoji-segmentation)
- [#56 Đọc trước ghi sau trong một frame, con tự biết vị trí](/blogs/facebook-read-then-write-dom)
- [#57 Hàng đợi lệnh cho video và stream sắp lại chunk](/blogs/facebook-video-command-queue)

*Phần 7–10*

- [#58 Ước lượng băng thông EWMA: loại outlier, nhớ qua phiên](/blogs/facebook-bandwidth-ewma-estimator)
- [#59 ABR theo độ tự tin phát và cắt bậc bitrate theo MOS](/blogs/facebook-abr-playback-confidence)
- [#60 Prefetch segment dự đoán từ manifest, parse hộp sidx](/blogs/facebook-dash-predicted-segments)
- [#61 Đọc metadata MP4/MOV ngay trên client](/blogs/facebook-mp4-metadata-client)
- [#62 Upload tiếp tục được: offset, hash dedupe, phát hiện treo](/blogs/facebook-resumable-upload)
- [#63 Fenwick tree: chọn ngẫu nhiên có trọng số và offset dòng](/blogs/facebook-fenwick-weighted-random)
- [#64 Vạch trục số và trục thời gian "đẹp"](/blogs/facebook-nice-axis-ticks)
- [#65 Damerau-Levenshtein theo dải chéo và tự sửa tên gõ sai](/blogs/facebook-damerau-levenshtein)
- [#66 PRNG có seed, shuffle tái lập và lấy mẫu trace](/blogs/facebook-seeded-prng-sampling)
- [#67 Cặp min/max-heap tái dùng vị trí trong danh sách ảo](/blogs/facebook-dual-heap-buffer-set)
- [#68 Memo nhiều đối số bằng Map/WeakMap và interning object](/blogs/facebook-multikey-memo-interning)
- [#69 Thống kê cửa sổ trượt và đại số khoảng thời gian](/blogs/facebook-moving-stat-intervals)
- [#70 Int64 từ hai số 32-bit, decode UTF, offset theo code point](/blogs/facebook-int64-utf-codepoints)
- [#71 Engine múi giờ IANA trên client, phát hiện lệch giờ](/blogs/facebook-client-iana-timezone)
- [#72 Tự cài semver range](/blogs/facebook-semver-range)
- [#73 Auto-link URL, cắt chữ an toàn, giới hạn LaTeX](/blogs/facebook-autolink-safe-truncate)
- [#74 Parser query kiểu PHP chống prototype pollution](/blogs/facebook-php-query-serializer)
- [#75 Popover tự lật theo phần tràn nhỏ nhất](/blogs/facebook-popover-auto-flip)
- [#76 Tiền tố for(;;) chống JSON hijacking, đọc stream](/blogs/facebook-csrf-prefix-streaming)
- [#77 Chống lộ Referer, linkshim, xoá token trên URL](/blogs/facebook-referrer-linkshim-url-scrub)
- [#78 setImmediate bằng postMessage, gom delta chuột theo frame](/blogs/facebook-setimmediate-mouse-batching)
- [#79 Phát hiện crash qua heartbeat, dò proxy cache hỏng](/blogs/facebook-crash-heartbeat-proxy-check)
- [#80 DPR vào cookie cho ảnh @2x, che khoá trong log](/blogs/facebook-dpr-cookie-secret-redaction)
- [#81 Flux waitFor tự viết và proxy có đệm](/blogs/facebook-flux-dispatch-buffered-proxy)
- [#82 Crop đúng tỉ lệ, xoay sticker bằng ma trận](/blogs/facebook-image-crop-rotation-geometry)

*Phần 11–15*

- [#83 Chia subdomain giữa các tab bằng lease, long-poll theo bảng trạng thái](/blogs/facebook-tab-subdomain-lease-longpoll)
- [#84 MQTT QoS1: giữ publish chờ ack, gửi lại khi kết nối lại](/blogs/facebook-mqtt-qos1-republish)
- [#85 Cache Promise gộp request, cache lỗi ngắn, đua dữ liệu nhúng sẵn](/blogs/facebook-promise-cache-preload-race)
- [#86 Lịch retry: backoff có trần, Fibonacci, báo lỗi CDN mỗi N ngày](/blogs/facebook-retry-backoff-schedules)
- [#87 Giữ nguyên tham chiếu nhánh dữ liệu không đổi](/blogs/facebook-relay-recycle-nodes)
- [#88 Store optimistic: copy-on-write, rollback rồi áp lại](/blogs/facebook-relay-optimistic-store)
- [#89 Chỉ mục subscription theo record, hàng đợi task theo chiều sâu](/blogs/facebook-relay-subscription-index)
- [#90 Phân trang connection: cursor khớp đầu, edge không trùng](/blogs/facebook-relay-connection-pagination)
- [#91 Profiler kiểu middleware và memo selector có lấy mẫu kiểm tra](/blogs/facebook-profiler-middleware-memo-check)
- [#92 Đọc EBML/WebM Cues để tìm byte range của segment](/blogs/facebook-webm-ebml-cues)
- [#93 Stream HTTP Range tạm dừng được, tải tiếp đúng byte](/blogs/facebook-pausable-range-stream)
- [#94 Bảng khoảng thời gian gắn nhãn và nhảy qua lỗ buffer](/blogs/facebook-tagged-time-ranges-gaps)
- [#95 Gom chunk cho SourceBuffer, đồng bộ video bằng playbackRate](/blogs/facebook-sourcebuffer-video-sync)
- [#96 Gom tin nhắn thành cụm, vạch ngày và avatar đã xem](/blogs/facebook-message-grouping)
- [#97 Bao nhiêu tab chat vừa màn hình, chuỗi luật mở tab](/blogs/facebook-chat-tab-policy)
- [#98 Phím tắt Markdown trong editor, Backspace để hoàn tác](/blogs/facebook-markdown-shortcuts-editor)
- [#99 Offset theo code point hay UTF-16: bốn bug cùng một gốc](/blogs/facebook-codepoint-offset-bugs)
- [#100 Typeahead không nhảy: cache tiền tố, chặn reflow, khoá hover](/blogs/facebook-typeahead-stable-results)
- [#101 Hit-test trên canvas bằng phát lại path, nét đứt và cung Bézier](/blogs/facebook-canvas-hit-regions)
- [#102 Vòng tròn theo mét trên bản đồ Mercator](/blogs/facebook-mercator-meter-circles)
- [#103 Dò tính năng trình duyệt: ảnh EXIF 2×1, getter bẫy, scrollbar](/blogs/facebook-feature-probe-tricks)
- [#104 Bug định dạng số và kiểm tra dữ liệu theo locale](/blogs/facebook-locale-validation-bugs)
- [#105 Dispose cho đúng: idle callback, splice(-1), xoá nhầm key](/blogs/facebook-dispose-leak-bugs)

*Phần 16*

- [#106 Hướng chữ cho từng đoạn: ký tự mạnh, thừa hướng, chữ ngoài BMP](/blogs/facebook-bidi-paragraph-direction)
- [#107 Nén log: Snappy bằng JS, CompressionStream, trace delta](/blogs/facebook-snappy-log-compression)
- [#108 Nhiều video, một tiếng: tắt tiếng có lý do](/blogs/facebook-audio-manager-one-sound)
- [#109 requestIdleCallback tự viết: chạy sau khi vẽ](/blogs/facebook-request-idle-callback-polyfill)

*Phần 17*

- [#110 Sticker động: sprite sheet, chống lem viền, phát hiện WebP động](/blogs/facebook-sticker-sprite-animation)
- [#111 Hot Like: giữ để to dần, ba nấc, và một cuộc đua khi thả tay](/blogs/facebook-hot-like-hold)
- [#112 Bảng chọn sticker: nhớ tab, danh sách gần đây, lỗi trong từng ô](/blogs/facebook-sticker-picker)
- [#113 Video nào được tự phát: chuỗi luật và phép so sánh có vùng hoà](/blogs/facebook-video-autoplay-rules)
- [#114 Chuẩn hoá cuộn chuột: ba đời sự kiện, một lỗi dấu, gom theo khung hình](/blogs/facebook-normalize-wheel)
- [#115 @keyframes sinh lúc chạy: ghi nhớ luật, chạy lại bằng reflow](/blogs/facebook-runtime-keyframes)

*Phần 18*

- [#116 Mention không cần @: chuỗi chiến lược và regex chỉ hiểu A-Z](/blogs/facebook-mention-strategies)
- [#117 "5 phút trước" cho cả trang: một bộ hẹn giờ, giờ của server](/blogs/facebook-relative-timestamp)
- [#118 LRU có hạn dùng bằng một bit: cơ hội thứ hai](/blogs/facebook-expiring-lru-cache)
- [#119 Định dạng tin nhắn Messenger: regex có biên, bong bóng code](/blogs/facebook-messenger-formatting)
- [#120 Khoá giữa các tab bằng localStorage: ghi, đợi, đọc lại](/blogs/facebook-storage-mutex)
- [#121 Màu da và giới tính emoji: vị trí của FE0F](/blogs/facebook-emoji-skin-tone)

*Phần 19*

- [#122 "Đang nhập..." trong chat: bộ hẹn giờ lười, một giây chờ](/blogs/facebook-typing-indicator)
- [#123 Hàng đợi sống trong RAM, xuống localStorage khi tab ẩn](/blogs/facebook-persisted-queue)
- [#124 Rút gọn số "1,2K": kiểm tra tràn khi làm tròn](/blogs/facebook-compact-number)
- [#125 Chặn bão log: một dòng cảnh báo thay cho ngàn dòng](/blogs/facebook-log-suppressor)
- [#126 Sắp xếp tự nhiên: Ad 2 trước Ad 10](/blogs/facebook-natural-sort)
- [#127 Đoán văn bản có phải markdown bằng regex rẻ](/blogs/facebook-markdown-detect)

*Phần 20*

- [#128 Ảnh thu nhỏ từ video: chọn khung có JPEG dài nhất](/blogs/facebook-video-thumbnails)
- [#129 Tự phát hiện video kẹt, không tin sự kiện waiting](/blogs/facebook-buffering-detector)
- [#130 Một suất tải cho cả trang: hàng đợi ưu tiên cho video](/blogs/facebook-download-priority-queue)
- [#131 Đồng hồ dùng chung: đếm thời gian xem một lần](/blogs/facebook-shared-stopwatch)
- [#132 Chỉ mục ngược cho ô tìm bạn bè, giao bằng bộ đếm](/blogs/facebook-local-typeahead-index)
- [#133 Gộp lời gọi, backoff √2 và thử lại có điều kiện dừng](/blogs/facebook-promise-rate-limit-retry)

*Phần 21*

- [#134 Phím tắt theo lớp, và bộ lọc "đang gõ thì thôi"](/blogs/facebook-keyboard-shortcut-layers)
- [#135 Regex hashtag cho mọi hệ chữ](/blogs/facebook-hashtag-unicode-regex)
- [#136 Sự kiện giữa các tab qua localStorage](/blogs/facebook-cross-tab-events)
- [#137 Ghép danh sách và thời lượng để dịch được](/blogs/facebook-list-duration-format)
- [#138 Sao chép có đường lùi, Ctrl+K kiểu Emacs](/blogs/facebook-clipboard-kill-ring)
- [#139 Bốn cái pool: object, khung hình, canvas, kích thước ảnh](/blogs/facebook-object-canvas-pools)

*Phần 22*

- [#140 Phát hiện chế độ tương phản cao bằng viền hai màu](/blogs/facebook-high-contrast-detect)
- [#141 Theo dõi kích thước bằng iframe vô hình](/blogs/facebook-element-resize-iframe)
- [#142 Textarea tự giãn bằng ô gương](/blogs/facebook-textarea-autosize-mirror)
- [#143 Khung vùng chọn và thanh công cụ nổi](/blogs/facebook-selection-rect-toolbar)
- [#144 Thanh tiến trình giả và dung lượng tệp](/blogs/facebook-fake-progress-file-size)
- [#145 Backspace, xoá từ và Ctrl+T theo grapheme](/blogs/facebook-editor-word-commands)

*Phần 23*

- [#146 Popover ở cuối trang, Tab đi như nằm cạnh nút mở](/blogs/facebook-popover-inline-tab-order)
- [#147 Web Push: đồng bộ mỗi lần tải trang, bấm thông báo về đúng tab](/blogs/facebook-web-push-registration)
- [#148 Xin license DRM qua EME](/blogs/facebook-eme-drm-license)
- [#149 Dán HTML vào editor: parse trơ, đổi thẻ thành khối](/blogs/facebook-draft-paste-html)
- [#150 Một trình phát, nhiều chỗ hiển thị](/blogs/facebook-portable-video-places)
- [#151 Cache tải trước video dùng một lần](/blogs/facebook-video-prefetch-cache)

*Phần 24*

- [#152 IntersectionObserver dự phòng, tự đo hình giao](/blogs/facebook-intersection-observer-fallback)
- [#153 Đường dẫn hướng cho video 360 độ](/blogs/facebook-360-video-guide-path)
- [#154 Nhiều luồng yêu cầu trên một kết nối MQTT](/blogs/facebook-request-streams-mqtt)
- [#155 Đọc URL theo kiểu nghi ngờ trước](/blogs/facebook-safe-uri-parsing)
- [#156 Xoá chữ quanh @nhắc tên: ba kiểu thay đổi của thực thể](/blogs/facebook-draft-entity-mutability)
- [#157 Lấy localStorage cho chắc, để máy chủ quyết định dọn gì](/blogs/facebook-safe-web-storage)

*Phần 25*

- [#158 Cache cho bảng cuộn dài, chỉ xin trước một trang](/blogs/facebook-paged-list-cache)
- [#159 Toán của carousel: căn giữa, căn đầu cuối, mũi tên tiếp](/blogs/facebook-carousel-offset-math)
- [#160 Menu nhảy tới vùng dựng từ landmark ARIA](/blogs/facebook-landmark-nav-menu)
- [#161 Áp lực ngược phía ghi: highWaterMark và ready](/blogs/facebook-writable-stream-backpressure)
- [#162 Trả handle đăng ký ngay, kết nối realtime tải sau](/blogs/facebook-deferred-subscription-handle)
- [#163 Bài đăng hiện ngay, chọn kiểu chờ theo nội dung](/blogs/facebook-optimistic-post-preview)

*Phần 26*

- [#164 Âm báo chỉ kêu một lần dù mở nhiều tab](/blogs/facebook-sound-tab-dedupe)
- [#165 Timer theo trang, huỷ hết khi chuyển trang mềm](/blogs/facebook-soft-nav-page-timers)
- [#166 Đo thao tác theo kịch bản và trigger](/blogs/facebook-perf-scenario-triggers)
- [#167 Tự đo tỉ lệ mất log](/blogs/facebook-funnel-loss-audit)
- [#168 Tải bảng theo từng ô, gom thành hình chữ nhật](/blogs/facebook-field-granular-loader)
- [#169 Hàng đợi tải ảnh có thu nhỏ và thử lại](/blogs/facebook-photo-upload-queue)

*Phần 27*

- [#170 Một bộ lắng nghe cho cả trang, hành vi viết trong HTML](/blogs/facebook-primer-event-delegation)
- [#171 Đo độ trễ một cú click tới khung hình kế tiếp](/blogs/facebook-event-latency-profiler)
- [#172 Dựng URL từ mẫu có khai báo kiểu](/blogs/facebook-typed-route-builder)
- [#173 Gắn token chống CSRF đúng miền](/blogs/facebook-csrf-token-attach)
- [#174 Gom ngữ cảnh log theo cây DOM](/blogs/facebook-dom-log-context)
- [#175 Định dạng ngày theo khoảng thời gian](/blogs/facebook-period-date-format)

*Phần 28*

- [#176 Sổ ghi thanh cố định và cuộn tới phần tử](/blogs/facebook-viewport-bounds-scroll)
- [#177 Ghép Resource Timing với request của ứng dụng](/blogs/facebook-resource-timing-match)
- [#178 Cài đặt hai bản: hiển thị và đã xác nhận](/blogs/facebook-confirmed-shadow-settings)
- [#179 TimeSlice, ngữ cảnh cho callback bất đồng bộ](/blogs/facebook-timeslice-async-context)
- [#180 Cắt danh sách cho thanh bên vừa màn hình](/blogs/facebook-fit-lists-to-height)
- [#181 Số liệu một phiên tìm kiếm](/blogs/facebook-search-session-metrics)

*Phần 29*

- [#182 Đọc marker JPEG và đoán ảnh 360](/blogs/facebook-jpeg-markers-photosphere)
- [#183 Store có lịch sử, quay lui và phát lại](/blogs/facebook-store-revert-replay)
- [#184 Ghi chú đo lường có kiểu và đối tượng rỗng](/blogs/facebook-typed-annotations-null-object)
- [#185 Trạng thái giao diện ghi vào URL và đọc ngược](/blogs/facebook-view-state-url-roundtrip)
- [#186 Khoảng năm, tháng, ngày giữa hai ngày](/blogs/facebook-calendar-period-diff)
- [#187 Chấm xanh online tự tắt đúng lúc](/blogs/facebook-presence-expiry-timers)

*Phần 30*

- [#188 Chuỗi hoạt ảnh không bị trôi](/blogs/facebook-animation-chain-lateness)
- [#189 Đại số của hàm easing](/blogs/facebook-easing-function-algebra)
- [#190 Đổi :) thành emoji đúng lúc](/blogs/facebook-emoticon-boundary-replace)
- [#191 Thanh tua video kéo được](/blogs/facebook-video-scrubber-drag)
- [#192 Khoảng ngày có preset và so sánh](/blogs/facebook-date-range-presets-compare)
- [#193 Chạy hàm khi đủ nhiều sự kiện](/blogs/facebook-callback-dependency-arbiter)

*Phần 31*

- [#194 Gói đường dẫn nút theo dõi vào một chuỗi](/blogs/facebook-tracking-node-path-encoding)
- [#195 Máy trạng thái đo độ trễ realtime](/blogs/facebook-realtime-beacon-state-machine)
- [#196 Vùng chọn ngược trong Draft.js](/blogs/facebook-draft-directional-selection)
- [#197 Giải mã ảnh mã hoá trong trình duyệt](/blogs/facebook-encrypted-image-decrypt)
- [#198 Hàng đợi nhấp nháy tiêu đề tab](/blogs/facebook-title-blink-queue)
- [#199 Cây lá của khối chữ Draft.js](/blogs/facebook-draft-block-tree-leaves)

*Phần 32*

- [#200 Gõ bằng bộ gõ trong Draft.js](/blogs/facebook-draft-ime-composition)
- [#201 Vùng chọn thành hai con số](/blogs/facebook-selection-text-offsets)
- [#202 Kho theo khoá và bộ tải gom id](/blogs/facebook-keyed-callback-manager)
- [#203 Gửi tín hiệu bằng ảnh và iframe trống](/blogs/facebook-async-signal-nonblocking-iframe)
- [#204 Giấu địa chỉ link trong thanh chat](/blogs/facebook-quiet-links-status-bar)
- [#205 Bộ lọc URI đổi tên miền](/blogs/facebook-uri-filter-hostname-rewrite)

*Phần 33*

- [#206 Chia bề rộng dock chat](/blogs/facebook-dock-tabs-width-split)
- [#207 Đổi khoá cả cây khối Draft.js](/blogs/facebook-draft-rekey-block-tree)
- [#208 Đếm tương tác người dùng với video](/blogs/facebook-video-interaction-counter)
- [#209 Chẩn đoán kết nối MQTT](/blogs/facebook-mqtt-connect-diagnosis)
- [#210 Giữ chỗ đọc khi DOM đổi phía trên](/blogs/facebook-scroll-aware-dom)
- [#211 Khung xem ảnh vừa màn hình](/blogs/facebook-photo-viewer-best-fit)

*Phần 34*

- [#212 Túi gom các đăng ký để huỷ một lần](/blogs/facebook-subscriptions-handler-bag)
- [#213 Câu tìm kiếm có cấu trúc của Facebar](/blogs/facebook-facebar-structured-query)
- [#214 Lịch chạy quảng cáo theo giờ trong tuần](/blogs/facebook-ads-daypart-schedule)
- [#215 Giờ trong ngày vòng qua nửa đêm](/blogs/facebook-time-of-day-wraparound)
- [#216 Danh sách bạn xếp hạng sẵn](/blogs/facebook-ranked-buddy-list)
- [#217 Con trỏ lật ảnh trên cửa sổ album](/blogs/facebook-photo-viewer-cursor)

*Phần 35*

- [#218 Một request, nhiều phản hồi](/blogs/facebook-multi-response-transport)
- [#219 Giới hạn góc nhìn ảnh 360 không trọn vòng](/blogs/facebook-partial-panorama-limits)
- [#220 Ghi nhiều style qua cssText](/blogs/facebook-style-apply-shorthand)
- [#221 Cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake)
- [#222 Module tải lười giữ mức ưu tiên](/blogs/facebook-deferred-module-priority)
- **#223 Cây đoạn thời gian từ Resource Timing** (bài này)

*Phần 36*

- [#224 Giờ địa phương rơi vào khoảng hụt hay chồng của DST](/blogs/facebook-dst-wall-clock-gap-overlap)
- [#225 Xoá vùng chọn trong cây khối của Draft.js](/blogs/facebook-draft-tree-remove-range)
- [#226 Cửa sổ tua lại của video trực tiếp](/blogs/facebook-live-rewind-window)
- [#227 Kiểm tra phần tử hiện ra khi cuộn](/blogs/facebook-on-visible-scroll-check)
- [#228 Một lần dán đi đường nào](/blogs/facebook-draft-paste-decision)
- [#229 Bộ đếm thời gian tự thân](/blogs/facebook-profiling-self-time-counters)

*Phần 37*

- [#230 Menu chọn thoát khỏi khung cuộn](/blogs/facebook-selector-escape-scroll-layer)
- [#231 Đường đi điều hướng và điểm bấm](/blogs/facebook-script-path-navigation-log)
- [#232 Chia chiều rộng cột bảng theo flexGrow](/blogs/facebook-fixed-table-flex-columns)
- [#233 Popup tự đổi kích thước theo nội dung](/blogs/facebook-popup-window-auto-size)
- [#234 Dirty bit cho từng hàng danh sách](/blogs/facebook-list-row-dirty-bits)
- [#235 Thử lại trang API và chia đôi limit](/blogs/facebook-graph-api-shrinking-page-retry)

*Phần 38*

- [#236 Đồng hồ "x phút trước" hẹn đúng lần đổi chữ](/blogs/facebook-live-timer-next-change)
- [#237 Cổng quyết định có báo tin nhắn hay không](/blogs/facebook-message-notification-gate)
- [#238 Chuỗi nguồn dự phòng cho request Relay](/blogs/facebook-relay-network-fallback-chain)
- [#239 Chính sách thử lại của Graph API](/blogs/facebook-graph-api-retry-policy)
- [#240 Trang bình luận có cờ ẩn hiện](/blogs/facebook-comment-list-page-states)
- [#241 Id cuộc trò chuyện có kiểu và bảng nối id](/blogs/facebook-typed-thread-id-map)

*Phần 39*

- [#242 Số đỏ trên biểu tượng thông báo và lịch sử số đếm](/blogs/facebook-jewel-badge-count-history)
- [#243 So hai ảnh chụp danh sách bình luận](/blogs/facebook-connection-snapshot-diff)
- [#244 Tìm trong cuộc trò chuyện, ngữ cảnh có tin lính canh](/blogs/facebook-in-thread-search-results)
- [#245 Cửa sổ cuộc gọi bắt tay bằng hai nonce](/blogs/facebook-call-popup-nonce-handshake)
- [#246 Bộ chọn ngày điền dần và phép kẹp theo tầng](/blogs/facebook-partial-date-picker-clamp)
- [#247 Dàn phẳng interaction trace cho profiler](/blogs/facebook-interaction-trace-flatten)

*Phần 40*

- [#248 Log luồng đăng bài có video](/blogs/facebook-video-post-flow-funnel)
- [#249 Tóm tắt cuộc gọi qua lần tải lại](/blogs/facebook-call-summary-persist)
- [#250 Timeout theo tốc độ khi gửi từng phần](/blogs/facebook-upload-chunk-adaptive-timeout)
- [#251 Đọc URL theo bảng kiểu của route](/blogs/facebook-typed-route-parse)
- [#252 Cổng chuyển dần sang endpoint mới](/blogs/facebook-endpoint-migration-gate)
- [#253 Tìm emoji theo từ đồng nghĩa](/blogs/facebook-emoji-synonym-search)

*Phần 41*

- [#254 Tua lại trạng thái debug của video](/blogs/facebook-debug-history-time-travel)
- [#255 Lọc lỗi theo cửa sổ và gắn trọng số](/blogs/facebook-error-sampling-weight)
- [#256 Video dự phòng khi tab không hoạt động](/blogs/facebook-video-fallback-inactive-tab)
- [#257 Chọn số vạch trục cho nhãn không trùng](/blogs/facebook-tick-label-collision)
- [#258 LRU xoá trong O(1) bằng số thế hệ](/blogs/facebook-lru-generation-clear)
- [#259 Cắt chữ nhiều nút bằng tìm nhị phân](/blogs/facebook-binary-search-ellipsis)

*Phần 42*

- [#260 Hồi sinh dấu đánh dấu trong payload server](/blogs/facebook-transport-marker-revive)
- [#261 Chờ phần tử được gắn vào DOM](/blogs/facebook-on-attached-to-dom)
- [#262 Kiểm tra bất biến cây khối Draft.js](/blogs/facebook-tree-block-invariants)
- [#263 Đếm khung rớt của animation](/blogs/facebook-animation-frame-drop-log)
- [#264 Gộp sâu với chiến lược mảng](/blogs/facebook-merge-deep-strategies)
- [#265 Dispatcher đăng ký store tường minh](/blogs/facebook-explicit-store-registration)

*Phần 43*

- [#266 Pool canvas WebGL có giới hạn](/blogs/facebook-webgl-canvas-pool)
- [#267 Theo dõi nơi còn gọi code cũ](/blogs/facebook-code-use-monitor)
- [#268 Lệnh DOM gửi kèm response](/blogs/facebook-async-dom-commands)
- [#269 Bảng route sắp theo độ cụ thể](/blogs/facebook-route-specificity-sort)
- [#270 Thay token không lặp dấu câu](/blogs/facebook-fbt-token-punctuation)
- [#271 Khoá cache từ props](/blogs/facebook-props-stringifier-key)

*Phần 44*

- [#272 Hai hàm so sâu](/blogs/facebook-deep-equals-vs-compare)
- [#273 Debounce chạy đầu](/blogs/facebook-debounce-leading-core)
- [#274 JSON-RPC hai chiều với iframe](/blogs/facebook-json-rpc-peer)
- [#275 Cắt chữ không cắt đôi range](/blogs/facebook-partition-text-ranges)
- [#276 Ô nhập mốc thời gian](/blogs/facebook-clock-timestamp-input)
- [#277 Hook state lưu localStorage](/blogs/facebook-stored-state-hook)

*Phần 45*

- [#278 Trộn bình luận theo giây video](/blogs/facebook-merge-comments-video-time)
- [#279 Video tự lặp có giới hạn](/blogs/facebook-video-loop-limit)
- [#280 Cập nhật chờ thread về](/blogs/facebook-delayed-thread-updates)
- [#281 Câu trả lời mẫu có ô điền](/blogs/facebook-saved-reply-tokens)
- [#282 Đổi store thành Promise](/blogs/facebook-store-to-promise)
- [#283 Ghép hàm so sánh](/blogs/facebook-comparator-factories)

*Phần 46*

- [#284 Kéo hay bấm theo ngưỡng](/blogs/facebook-drag-click-threshold)
- [#285 Thời lượng không dùng tháng trung bình](/blogs/facebook-duration-average-month)
- [#286 Xoay ảnh 360 theo cuộn](/blogs/facebook-360-scroll-parallax)
- [#287 Tên trong dòng đã thu hồi tin nhắn](/blogs/facebook-unsent-message-label)
- [#288 Mốc thời gian phụ đề](/blogs/facebook-caption-timestamps)
- [#289 Di chuyển khối trong cây Draft.js](/blogs/facebook-draft-move-block)

*Phần 47*

- [#290 EventEmitter khi đang phát](/blogs/facebook-emitter-reentry)
- [#291 Giờ hẹn theo múi giờ của tiệm](/blogs/facebook-shop-time-label)
- [#292 Ô hạn dùng thẻ MM/YY](/blogs/facebook-card-expiry-input)
- [#293 Đọc trường JSON theo đường dẫn](/blogs/facebook-path-field-parser)
- [#294 So hai vùng nhắm quảng cáo](/blogs/facebook-location-spec-equal)
- [#295 Tự đọc chuỗi ISO 8601](/blogs/facebook-iso-date-parse)

*Phần 48*

- [#296 Đóng băng sâu và cập nhật sâu](/blogs/facebook-deep-freeze)
- [#297 Toạ độ có hệ viewport, document](/blogs/facebook-dom-point)
- [#298 Placeholder vẫn hiện khi đã focus](/blogs/facebook-sticky-placeholder)
- [#299 Ô chọn tệp: chọn lại cùng tệp](/blogs/facebook-file-picker-reselect)
- [#300 Chặn bôi đen chữ theo vùng](/blogs/facebook-no-select-zones)
- [#301 Khoá tỉ lệ rộng/cao và điểm ảnh thật](/blogs/facebook-aspect-lock-size)

*Phần 49*

- [#302 Thả cả thư mục vào trang](/blogs/facebook-folder-drop-recursive)
- [#303 Cảnh báo Self-XSS trong console](/blogs/facebook-self-xss-console-warning)
- [#304 Chuỗi đã dịch giả làm chuỗi](/blogs/facebook-fbt-result-string)
- [#305 Che mờ cả trang trừ một phần tử](/blogs/facebook-spotlight-four-blinds)
- [#306 Cấu hình tooltip từ data-* và kho](/blogs/facebook-tooltip-data-attrs)
- [#307 Lịch sử ngôn ngữ trong cookie](/blogs/facebook-locale-history-cookie)

*Phần 50*

- [#308 Callback đúng một lần cho request CORS](/blogs/facebook-cors-request-once)
- [#309 Ghi nhận khi phần tử hiện trọn vẹn](/blogs/facebook-full-view-two-corners)
- [#310 Menu mở khi rê chuột, nuốt click 250ms](/blogs/facebook-hover-menu-click-guard)
- [#311 Đóng popover khi khung cuộn trôi đi](/blogs/facebook-layer-hide-on-scroll)
- [#312 Menu chọn một và chọn nhiều](/blogs/facebook-selectable-menu-modes)
- [#313 Giữ con trỏ khi đổi sang soạn thảo khối](/blogs/facebook-caret-flat-to-blocks)

*Phần 51*

- [#314 Huỷ vùng trang kéo theo vùng bên trong](/blogs/facebook-pagelet-destroy-tree)
- [#315 Bật tắt behavior theo lớp](/blogs/facebook-behavior-subclass-id)
- [#316 Nghe nhiều store, tính lại một lần](/blogs/facebook-store-coalesce-recalc)
- [#317 Thông báo desktop thay nhau theo tag](/blogs/facebook-notification-tag-replace)
- [#318 Nháp ô soạn bài giữ tệp đang tải](/blogs/facebook-composer-draft-resume)
- [#319 Số bình luận và chuỗi hiển thị](/blogs/facebook-comment-count-display)

*Phần 52*

- [#320 Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities)
- [#321 Bộ nhớ snapshot cho debugger time travel](/blogs/facebook-debug-snapshot-ring)
- [#322 Điều khiển toàn màn hình cho trình phát video](/blogs/facebook-fullscreen-controller)
- [#323 Giới hạn HD, UHD và ngưỡng MOS](/blogs/facebook-rendition-restrictions)
- [#324 Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




