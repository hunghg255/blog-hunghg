---
title: 'Học từ Facebook #151: Tải trước vài giây đầu của video, cache dùng một lần và hết hạn sau 5 giây'
description: 'Cuộn tới gần một video thì tải trước init segment và đoạn media đầu tiên, để lúc bấm phát là có hình ngay. Facebook có một cache riêng cho việc này: khoá cache bỏ các tham số ký mà CDN đổi theo từng lần cấp URL, mỗi mục chỉ lấy được một lần và tự hết hạn sau 5 giây, số video tải cùng lúc có giới hạn, và có thể gộp các đoạn thành một request. Bài này đọc VideoDashPrefetchCache, chỉ ra một chỗ cắt phản hồi gộp chỉ đúng khi đoạn đầu bắt đầu từ byte 0, và viết lại thành một cache có hàng đợi.'
date: '2026-12-14T01:50'
series: facebook
seriesOrder: 151
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-video-prefetch-cache.png
tags: ['facebook', 'video', 'dash', 'prefetch', 'cache']
---

Video trong bảng tin bắt đầu phát chậm vì hai thứ: phải tải **init segment** (phần đầu file chứa cấu hình codec), rồi phải tải **đoạn media đầu tiên** đủ để giải mã khung hình đầu. Với DASH, đó là hai request có header `Range`. Nếu đợi người dùng cuộn tới hoặc bấm phát mới tải, họ nhìn khung đen.

Cách chữa quen thuộc: tải trước. Khi video sắp vào màn hình, tải hai đoạn đó và giữ lại. Nhưng giữ ở đâu, giữ bao lâu, và làm sao biết request của trình phát lát nữa trùng với cái đã tải trước, khi URL của CDN chứa chữ ký thay đổi mỗi lần server cấp?

Facebook có một module riêng cho việc này, `VideoDashPrefetchCache`. Bài này đọc nó và viết lại. Phần "tải trước theo chất lượng mạng" cho bảng tin đã có ở [#30](/blogs/facebook-network-aware-prefetch); bài này đi vào cache ở tầng byte của video.

> [!TIP]
> **Tóm tắt**
> - **Khoá cache bỏ tham số ký**: các tham số `oh`, `__gda__` và mọi tham số bắt đầu bằng `_nc` bị bỏ khỏi URL trước khi làm khoá. Hai URL cùng file nhưng khác chữ ký trúng cùng một ô. Tham số hết hạn `oe` vẫn giữ.
> - **Dùng một lần**: trình phát lấy mục bằng thao tác "lấy rồi xoá". Không giữ byte video trong RAM lâu hơn cần thiết.
> - **Hết hạn sau 5 giây**: mục không ai lấy sau 5 giây bị bỏ. Tải trước mà người dùng cuộn qua thì không tốn RAM mãi.
> - **Giới hạn số video tải cùng lúc**: quá giới hạn thì vào hàng đợi; rời trang thì huỷ hết.
> - **Gộp đoạn**: các đoạn cùng URL có thể gộp thành một request từ byte nhỏ nhất tới byte lớn nhất, rồi cắt ra. Phép cắt của bản gốc dùng vị trí tuyệt đối, chỉ đúng khi đoạn đầu bắt đầu từ byte 0.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/video-prefetch" title="Demo video-prefetch" loading="lazy" style="height: 1000px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/video-prefetch" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/videoPrefetch.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/videoPrefetch.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Mạng trong demo là mô phỏng (độ trễ chỉnh được, request huỷ được). Cuộn tới một video để tải trước hai video kế tiếp, rồi bấm Phát: trình phát xin URL **mới** từ "server", chữ ký khác, nhưng vẫn trúng cache nhờ khoá đã chuẩn hoá. Đợi quá thời gian hết hạn rồi bấm thì trượt.

## Facebook làm thế nào?

### Khoá cache

URL video trên CDN của Facebook có nhiều tham số: một số xác định file, một số là chữ ký và thông tin định tuyến được cấp mới mỗi lần server trả URL. Nếu dùng nguyên URL làm khoá, request tải trước và request của trình phát (nhận URL ở lần gọi API sau) sẽ không bao giờ trùng.

Hàm làm khoá xoá khỏi query: `oh` (chữ ký), `__gda__`, và mọi tham số có tiền tố `_nc` (định tuyến, cache node). Tham số `oe` (thời điểm hết hạn) vẫn giữ. Khoá của một mục là URL đã chuẩn hoá cộng khoảng byte.

### Mục dùng một lần, hết hạn sau 5 giây

Mỗi mục là một promise trả về dữ liệu. Khi thêm mục, cache đặt một bộ hẹn giờ 5 giây để xoá nó. Trình phát lấy dữ liệu bằng `getAndDelete`: trả promise và xoá mục ngay. Lấy lần hai thì trượt.

Hai quyết định này đi cùng nhau. Byte video chỉ có ích cho **một** lần khởi động phát; sau đó trình phát tự quản lý buffer trong `SourceBuffer`. Giữ bản sao trong cache là tốn RAM gấp đôi. Và nếu người dùng cuộn qua mà không xem, 5 giây là đủ để biết dữ liệu không được dùng.

### Hàng đợi và huỷ

Cache có giới hạn số video tải trước cùng lúc (`maxPrefetchVideosNum`). Quá giới hạn thì yêu cầu mới vào hàng đợi, chạy khi một video tải xong. Request dùng `fetch` với `AbortController` (hoặc XHR ở nơi không có `fetch`); rời trang thì mọi request bị huỷ.

Module còn bỏ qua việc tải trước khi băng thông tự phát đang bị giới hạn, chỉ gửi cookie (`credentials`) cho tên miền CDN của Facebook trừ vài tên miền con, và có header riêng cho CDN Akamai khi dùng byte range.

### Chọn chất lượng để tải trước

Video có nhiều bản (representation) với bitrate khác nhau. Module bắt đầu từ bản **mặc định** (id kết thúc bằng `d`), rồi nâng lên bản cao hơn chừng nào băng thông ước lượng còn lớn hơn bitrate của bản đó. Không có ước lượng thì giữ bản mặc định. Tải trước đúng bản mà trình phát sẽ chọn thì mới trúng cache; tải bản khác là phí.

### Gộp đoạn

Với init segment (byte 0 tới vài trăm) và đoạn media đầu (ngay sau đó) cùng một URL, gửi hai request là thừa. Module có thể gộp: một request từ byte bắt đầu nhỏ nhất tới byte kết thúc lớn nhất, rồi cắt phản hồi thành từng đoạn để cất vào cache.

Phép cắt dùng `start` và `end` của từng đoạn làm vị trí trong phản hồi. Phản hồi của request gộp bắt đầu ở byte `min start` của file, nên vị trí đúng phải trừ đi `min start`. Bản gốc không trừ. Khi đoạn đầu là init segment bắt đầu từ byte 0 thì hai cách trùng nhau, nên lỗi không lộ ra. Nếu gộp hai đoạn media ở giữa file (ví dụ 1000–1003 và 1004–1007), phép cắt tuyệt đối đọc ra ngoài phản hồi.

## Bên trong: vì sao không để HTTP cache lo

Trình duyệt có HTTP cache, sao không cứ `fetch` trước rồi để trình phát `fetch` lại, trúng cache của trình duyệt?

- **Range request** và HTTP cache không phải lúc nào cũng hợp nhau: cache phải lưu và ghép phần của tài nguyên, và hành vi khác nhau giữa trình duyệt.
- **URL khác nhau** vì chữ ký: HTTP cache khoá theo URL đầy đủ, nên request của trình phát với chữ ký mới không trúng.
- **Thời gian sống** do header của CDN quyết định, không do trang. Cache riêng cho trang tự chọn 5 giây.

Cache trong bộ nhớ của trang giải quyết cả ba: khoá do trang chuẩn hoá, khoảng byte là một phần của khoá, thời gian sống do trang đặt.

## Viết lại

::: spoiler `src/lib/videoPrefetch.ts`: khoá chuẩn hoá, gộp và cắt đúng, chọn bản, cache có hàng đợi

```ts
/**
 * Tải trước vài đoạn đầu của video sắp xem, giữ trong một cache dùng một lần,
 * hết hạn sau vài giây. Ý tưởng từ VideoDashPrefetchCache của Facebook; đây là
 * bản viết lại, không phải mã của Meta.
 */

export interface ByteRange {
  url: string;
  start: number;
  /** byte cuối, tính cả (như header Range). */
  end: number;
}

/**
 * Khoá cache: bỏ các tham số ký và hết hạn mà CDN đổi theo từng lần cấp URL,
 * để hai URL cùng một file trúng cùng một ô. Bản gốc bỏ `oh`, `__gda__` và mọi
 * tham số bắt đầu bằng `_nc`.
 */
export function cacheKey(url: string, drop: { names?: string[]; prefixes?: string[] } = { names: ['oh', '__gda__'], prefixes: ['_nc'] }): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  for (const k of [...u.searchParams.keys()]) {
    if (drop.names?.includes(k) || drop.prefixes?.some((p) => k.startsWith(p))) u.searchParams.delete(k);
  }
  return u.toString();
}

export function rangeKey(r: ByteRange): string {
  return `${cacheKey(r.url)}#${r.start}-${r.end}`;
}

/** Gộp các đoạn cùng URL thành một đoạn [min start, max end]; khác URL thì không gộp. */
export function consolidate(ranges: readonly ByteRange[]): ByteRange | null {
  if (ranges.length === 0) return null;
  const url = ranges[0].url;
  if (ranges.some((r) => r.url !== url)) return null;
  return { url, start: Math.min(...ranges.map((r) => r.start)), end: Math.max(...ranges.map((r) => r.end)) };
}

/** Số byte tải thừa vì gộp: các khe giữa những đoạn không liền nhau. */
export function wastedBytes(ranges: readonly ByteRange[]): number {
  const merged = consolidate(ranges);
  if (!merged) return 0;
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  let covered = 0;
  let curStart = -1;
  let curEnd = -2;
  for (const r of sorted) {
    if (r.start > curEnd + 1) {
      if (curEnd >= curStart && curStart >= 0) covered += curEnd - curStart + 1;
      curStart = r.start;
      curEnd = r.end;
    } else curEnd = Math.max(curEnd, r.end);
  }
  if (curStart >= 0) covered += curEnd - curStart + 1;
  return merged.end - merged.start + 1 - covered;
}

/**
 * Cắt một đoạn ra khỏi phản hồi đã gộp. Phản hồi bắt đầu ở `merged.start`,
 * nên phải trừ đi. Bản gốc cắt theo `start` tuyệt đối, chỉ đúng khi đoạn đầu
 * tiên bắt đầu từ byte 0 (thường là init segment).
 */
export function sliceFromMerged(buf: ArrayBuffer, merged: ByteRange, r: ByteRange, absoluteLikeOriginal = false): ArrayBuffer {
  const base = absoluteLikeOriginal ? 0 : merged.start;
  return buf.slice(r.start - base, r.end - base + 1);
}

export interface Representation {
  id: string;
  bandwidth: number;
}

/**
 * Chọn chất lượng để tải trước: bắt đầu từ bản mặc định, lấy bản cao nhất
 * mà băng thông ước lượng vẫn lớn hơn. Không có ước lượng thì giữ mặc định.
 */
export function pickRepresentation<T extends Representation>(reps: readonly T[], bandwidth: number | null, isDefault: (r: T) => boolean): T | undefined {
  let chosen = reps.find(isDefault);
  if (!bandwidth) return chosen;
  for (const r of reps) {
    const cur = chosen?.bandwidth ?? 0;
    if (cur > r.bandwidth) continue;
    if (bandwidth > r.bandwidth) chosen = r;
  }
  return chosen;
}

export interface PrefetchBatch {
  videoId: string;
  ranges: ByteRange[];
}

export interface PrefetchOptions {
  fetchRange: (r: ByteRange, signal: AbortSignal) => Promise<ArrayBuffer>;
  /** Mục chưa dùng tới sau ngần này thì bỏ. Bản gốc: 5 giây. */
  ttlMs?: number;
  /** Số video tải trước cùng lúc; 0 là không giới hạn. */
  maxConcurrent?: number;
  /** Gộp các đoạn cùng URL thành một request. */
  consolidate?: boolean;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
  onEvent?: (e: { type: 'sent' | 'hit' | 'miss' | 'expired' | 'queued' | 'aborted'; key?: string; videoId?: string }) => void;
}

export function createPrefetchCache(o: PrefetchOptions) {
  const ttl = o.ttlMs ?? 5000;
  const max = o.maxConcurrent ?? 2;
  const setT = o.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearT = o.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
  const entries = new Map<string, { promise: Promise<ArrayBuffer>; timer: unknown }>();
  const controllers = new Set<AbortController>();
  const queue: PrefetchBatch[] = [];
  let running = 0;

  const put = (key: string, promise: Promise<ArrayBuffer>) => {
    promise.catch(() => {}); // lỗi chỉ hiện ra khi có người lấy
    const timer = setT(() => {
      if (entries.delete(key)) o.onEvent?.({ type: 'expired', key });
    }, ttl);
    entries.set(key, { promise, timer });
  };

  const run = (batch: PrefetchBatch) => {
    running++;
    const todo = batch.ranges.filter((r) => !entries.has(rangeKey(r)));
    const ctrl = new AbortController();
    controllers.add(ctrl);
    const merged = o.consolidate ? consolidate(todo) : null;
    let promises: Promise<ArrayBuffer>[];
    if (merged && todo.length > 1) {
      const whole = o.fetchRange(merged, ctrl.signal);
      o.onEvent?.({ type: 'sent', key: rangeKey(merged), videoId: batch.videoId });
      promises = todo.map((r) => {
        const p = whole.then((buf) => sliceFromMerged(buf, merged, r));
        put(rangeKey(r), p);
        return p;
      });
    } else {
      promises = todo.map((r) => {
        const p = o.fetchRange(r, ctrl.signal);
        o.onEvent?.({ type: 'sent', key: rangeKey(r), videoId: batch.videoId });
        put(rangeKey(r), p);
        return p;
      });
    }
    Promise.allSettled(promises).then(() => {
      controllers.delete(ctrl);
      running--;
      const next = queue.shift();
      if (next) run(next);
    });
  };

  return {
    /** Xếp một lô tải trước; vượt giới hạn thì vào hàng đợi. */
    prefetch(batch: PrefetchBatch) {
      if (max === 0 || running < max) run(batch);
      else {
        queue.push(batch);
        o.onEvent?.({ type: 'queued', videoId: batch.videoId });
      }
    },
    has: (r: ByteRange) => entries.has(rangeKey(r)),
    /** Lấy và xoá: mỗi mục chỉ dùng một lần. Trượt thì trả undefined để trình phát tự tải. */
    take(r: ByteRange): Promise<ArrayBuffer> | undefined {
      const key = rangeKey(r);
      const e = entries.get(key);
      if (!e) {
        o.onEvent?.({ type: 'miss', key });
        return undefined;
      }
      clearT(e.timer);
      entries.delete(key);
      o.onEvent?.({ type: 'hit', key });
      return e.promise;
    },
    /** Rời trang: huỷ mọi request đang chạy, xoá cache và hàng đợi. */
    abortAll() {
      for (const c of controllers) c.abort();
      controllers.clear();
      for (const e of entries.values()) clearT(e.timer);
      entries.clear();
      queue.length = 0;
      o.onEvent?.({ type: 'aborted' });
    },
    size: () => entries.size,
    pending: () => queue.length,
    running: () => running,
  };
}
```

:::

## Đi qua code

- **`cacheKey(url, drop)`** xoá tham số theo tên và theo tiền tố, mặc định như bản gốc. URL không parse được thì trả nguyên chuỗi.
- **`rangeKey`** là khoá của một mục: URL chuẩn hoá cộng `#start-end`.
- **`consolidate`** gộp các đoạn **cùng URL** thành `[min start, max end]`; khác URL thì trả `null` để không gộp.
- **`wastedBytes`** đếm số byte thừa khi gộp các đoạn có khe hở, để quyết định có nên gộp không. Hai đoạn liền nhau thì không thừa byte nào.
- **`sliceFromMerged(buf, merged, r)`** trừ `merged.start` trước khi cắt. Tham số `absoluteLikeOriginal` giữ lại cách cắt của bản gốc để demo so sánh.
- **`pickRepresentation`** bắt đầu từ bản mặc định, duyệt các bản, bỏ qua bản thấp hơn bản đang chọn, nâng lên khi băng thông lớn hơn bitrate. Kết quả không bao giờ thấp hơn bản mặc định.
- **`createPrefetchCache`** nhận `fetchRange(range, signal)` (để dùng `fetch`, XHR hay mạng giả), thời gian sống, giới hạn đồng thời, cờ gộp, và bộ hẹn giờ (để test bằng đồng hồ giả):
  - `prefetch(batch)`: chạy ngay nếu còn suất, không thì vào hàng; bỏ các đoạn đã có trong cache.
  - `take(range)`: lấy và xoá, huỷ bộ hẹn giờ; trượt thì trả `undefined` để trình phát tự tải.
  - `abortAll()`: huỷ request, xoá cache và hàng đợi.
  - Lỗi của promise tải trước được nuốt lúc cất (để không có lỗi "unhandled rejection"), và chỉ lộ ra cho ai `take` đúng mục đó.

## Tại sao không làm cách khác?

- **Giữ mục lâu hơn, đến khi bộ nhớ đầy.** Byte video lớn và chỉ dùng một lần. Thời gian sống ngắn và lấy-rồi-xoá giữ RAM gần như không đổi dù người dùng cuộn qua hàng trăm video.
- **Service worker cache.** Bền qua lần tải trang, nhưng tốn đĩa và phải tự dọn. Với vài giây đầu của video trong bảng tin, bộ nhớ trang là đủ.
- **Tải trước cả video.** Phí băng thông nặng cho video người dùng sẽ cuộn qua. Chỉ init segment và đoạn đầu là đủ để bắt đầu; phần sau để trình phát tải theo ABR.
- **`<link rel="preload">`.** Không cho chỉ định khoảng byte và không chuẩn hoá được khoá.

## Edge case và cạm bẫy

- **Chuẩn hoá quá tay.** Bỏ nhầm tham số xác định file (bản hay độ phân giải) thì hai file khác nhau trúng cùng khoá, trình phát nhận nhầm dữ liệu. Danh sách tham số bỏ đi phải khớp với CDN của bạn; giữ lại tham số không chắc.
- **Chữ ký hết hạn.** Nếu `oe` (hết hạn) khác nhau giữa hai lần cấp, khoá không trùng. Bản gốc giữ `oe`, có lẽ vì hai URL cấp gần nhau có cùng hạn. Nếu CDN của bạn đổi hạn mỗi lần, cân nhắc bỏ nó khỏi khoá.
- **Băng thông đổi giữa lúc tải trước và lúc phát.** Tải trước bản 720p, lúc phát trình phát chọn 360p, trượt cache. Dùng cùng hàm chọn bản và cùng ước lượng băng thông cho cả hai.
- **Gộp đoạn có khe lớn.** Hai đoạn cách xa nhau trong file mà gộp thì tải cả phần giữa. Kiểm tra `wastedBytes` trước khi gộp.
- **Cookie cho CDN.** Gửi `credentials: 'include'` tới tên miền khác bắt CDN trả header CORS cho phép credentials. Bản gốc chỉ gửi cho tên miền CDN của chính họ, trừ vài tên miền con.
- **Hết hạn khi đang tải.** Bộ hẹn giờ chạy từ lúc **bắt đầu** tải, không phải lúc tải xong. Mạng chậm thì phần lớn 5 giây đã trôi qua trước khi dữ liệu về.

## Dùng trong dự án

```ts
const prefetch = createPrefetchCache({
  fetchRange: (r, signal) =>
    fetch(r.url, { headers: { Range: `bytes=${r.start}-${r.end}` }, signal }).then((res) => res.arrayBuffer()),
  ttlMs: 5000,
  maxConcurrent: 2,
  consolidate: true,
});

// Khi video sắp vào màn hình (IntersectionObserver với rootMargin):
const rep = pickRepresentation(manifest.reps, bandwidthEstimate(), (r) => r.id.endsWith('d'))!;
prefetch.prefetch({ videoId, ranges: [rep.initRange, rep.firstSegmentRange] });

// Trong trình phát, trước khi tự tải một đoạn:
const cached = prefetch.take(range);
const data = cached ? await cached : await fetchRange(range);

// Rời trang:
addEventListener('pagehide', () => prefetch.abortAll());
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { cacheKey, consolidate, createPrefetchCache, sliceFromMerged } from './videoPrefetch';

test('khoá bỏ chữ ký, giữ oe', () => {
  const a = 'https://cdn.example/v.mp4?efg=1&_nc_ht=x&oh=AAA&oe=E1';
  const b = 'https://cdn.example/v.mp4?efg=1&_nc_cat=9&oh=BBB&oe=E1';
  expect(cacheKey(a)).toBe(cacheKey(b));
  expect(cacheKey(a)).toBe('https://cdn.example/v.mp4?efg=1&oe=E1');
});

test('cắt phản hồi gộp khi không bắt đầu từ 0', () => {
  const ranges = [
    { url: 'f', start: 100, end: 103 },
    { url: 'f', start: 104, end: 107 },
  ];
  const merged = consolidate(ranges)!;
  const buf = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]).buffer;
  expect([...new Uint8Array(sliceFromMerged(buf, merged, ranges[1]))]).toEqual([4, 5, 6, 7]);
  expect(new Uint8Array(sliceFromMerged(buf, merged, ranges[1], true)).length).toBe(0);
});

test('lấy một lần, hết hạn theo đồng hồ giả', async () => {
  const timers: (() => void)[] = [];
  const c = createPrefetchCache({
    fetchRange: async (r) => new ArrayBuffer(r.end - r.start + 1),
    setTimer: (fn) => timers.push(fn),
    clearTimer: () => {},
  });
  const r = { url: 'https://cdn/x', start: 0, end: 9 };
  c.prefetch({ videoId: 'x', ranges: [r, { ...r, start: 10, end: 19 }] });
  expect(c.take(r)).toBeDefined();
  expect(c.take(r)).toBeUndefined();
  timers.forEach((fn) => fn()); // 5 giây trôi qua
  expect(c.size()).toBe(0);
});
```

:::

## So với thư viện và chuẩn web

- **Shaka Player** có cơ chế tải trước (preload) cho phép bắt đầu tải manifest và segment đầu trước khi gắn vào phần tử video.
- **hls.js** có tuỳ chọn tải trước và `startFragPrefetch` để tải trước fragment đầu.
- **HTTP Range** (RFC 9110) là nền của mọi thứ ở đây; phản hồi `206 Partial Content` kèm `Content-Range` cho biết byte nào đã về, nên kiểm tra nó thay vì giả định server trả đúng khoảng đã xin.
- Trong series: [#30](/blogs/facebook-network-aware-prefetch) (tải trước theo chất lượng mạng), [#58](/blogs/facebook-bandwidth-ewma-estimator) (ước lượng băng thông), [#130](/blogs/facebook-download-priority-queue) (hàng đợi tải theo ưu tiên).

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
- **#151 Cache tải trước video dùng một lần** (bài này)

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
- [#223 Cây đoạn thời gian từ Resource Timing](/blogs/facebook-resource-timing-segment-tree)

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




