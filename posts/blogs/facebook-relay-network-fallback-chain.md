---
title: 'Học từ Facebook #238: Lớp mạng của Relay là một chuỗi ifEmpty: dữ liệu tải trước, cache, rồi mới tới mạng'
description: 'createRelayFBNetworkFetchExperiment dựng hàm fetch cho Relay trên facebook.com bằng ba observable nối nhau: bản server đã đẩy sẵn, cache phản hồi, rồi request mạng; nguồn sau chỉ chạy khi nguồn trước kết thúc mà không có gì. Bài này đọc cách nối chuỗi, vì sao bản tải trước lỗi thì "rơi xuống" còn lỗi CRITICAL thì không, chuyện mutation xoá sạch cache, và vì sao mutation không bao giờ được thử lại.'
date: '2026-12-17T13:20'
series: facebook
seriesOrder: 238
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-relay-network-fallback-chain.png
tags: ['facebook', 'relay', 'graphql', 'cache', 'observable']
---

Relay giao việc gửi truy vấn cho một hàm do ứng dụng cung cấp: nhận truy vấn và biến, trả về một Observable các phản hồi. Ở facebook.com, hàm đó không chỉ gọi mạng. Trước mạng còn hai nguồn: phản hồi mà server đã tính và đẩy sẵn cùng trang (để truy vấn đầu tiên khỏi phải chờ một vòng request), và một cache phản hồi trong bộ nhớ.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), module `createRelayFBNetworkFetchExperiment` (bundle `154.js`) dựng hàm fetch đó, cùng `RelayPrefetchedResponseProvider` lo nguồn tải trước. Cả chuỗi gói gọn trong một dòng: `prefetch.ifEmpty(cache).ifEmpty(network)`. Phần đáng đọc là các quy tắc nhỏ quanh dòng đó: nguồn nào được bỏ qua khi nào, lỗi nào làm chuỗi rơi xuống nguồn sau, lỗi nào làm cả chuỗi dừng.

> [!TIP]
> **Tóm tắt**
> - `ifEmpty(b)`: nếu observable kết thúc mà chưa phát giá trị nào thì đăng ký sang `b`. Chuỗi là bản tải trước → cache → mạng.
> - Bản tải trước chỉ dùng cho truy vấn đọc. Stream của nó lỗi thì được đổi thành "kết thúc", nên chuỗi rơi xuống nguồn sau. Huỷ đăng ký thì xoá bản tải trước khỏi bộ nhớ: mỗi bản dùng một lần. Giá trị lấy được cũng được ghi vào cache.
> - Cache chỉ dùng cho truy vấn đọc và bị bỏ qua khi `force` bật. Khoá là id của truy vấn (hoặc chính văn bản truy vấn) cộng biến.
> - Phản hồi mạng của truy vấn đọc được ghi vào cache, trừ phản hồi dạng mảng. Phản hồi của mutation xoá *toàn bộ* cache, trừ các mutation nằm trong danh sách được phép.
> - Lỗi có `severity: "CRITICAL"` trong payload thành lỗi của stream, kể cả khi nó tới từ bản tải trước. Mutation gửi với `setSkipRetry(true)`: không thử lại.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/fetch-fallback-chain" title="Demo chuỗi dự phòng tải trước, cache, mạng" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/fetch-fallback-chain" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/fetchFallbackChain.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/fetchFallbackChain.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm "Server đẩy sẵn" rồi chạy `ProfileQuery`: dữ liệu tới từ bản tải trước sau khoảng 150ms. Chạy lại: lần này từ cache, ngay lập tức. Chạy lần ba với `force` bật: rơi xuống mạng (bản tải trước đã dùng hết). Chạy `LikePostMutation` rồi `ProfileQuery`: cache đã bị xoá, phải gọi mạng lại. `MarkSeenMutation` thì không xoá cache. Bật "Bản tải trước bị đứt" để thấy chuỗi tự rơi xuống nguồn sau.

## Facebook làm thế nào?

Hàm fetch dựng ba observable rồi nối chúng:

```js
// createRelayFBNetworkFetchExperiment (rút gọn, đổi tên biến)
return function fetch(operation, variables, cacheConfig, uploadables, onLog) {
  let network = createNetworkObservable(graphURI, transport, headers, operation,
    variables, uploadables, extraParams, getAnalyticsTags, retryDelays, fetchTimeout);
  if (responseCache) network = writeToCache(network, operation, variables, responseCache, mutationWhitelist);

  let chain = fromPrefetcher(operation, variables, logInfo, responseCache, cacheConfig, actorID, onLog);
  if (responseCache) chain = chain.ifEmpty(fromCache(operation, variables, logInfo, cacheConfig, responseCache, onLog));
  chain = chain.ifEmpty(network);
  return profile(logInfo, chain);    // RelayProfiler: bắt đầu khi đăng ký, dừng ở giá trị đầu hoặc lỗi
};
```

Nguồn cache là một observable phát đồng bộ rồi kết thúc:

```js
// (rút gọn)
function fromCache(operation, variables, logInfo, cacheConfig, cache, onLog) {
  return Observable.create((sink) => {
    if (operation.operationKind === 'query' && !cacheConfig.force) {
      const hit = cache.get(operation.id ?? operation.text, variables);
      if (hit) { onLog?.({ cached: true }); logInfo.usedCache = true; sink.next(hit); }
    }
    sink.complete();
  });
}
```

Ghi vào cache được gắn vào observable mạng bằng `do`, nên chỉ chạy khi mạng thực sự được gọi:

```js
// (rút gọn)
network.do({ next(payload) {
  if (operation.operationKind === 'mutation') {
    if (!whitelist?.[operation.name]) cache.clear();
  } else if (!Array.isArray(payload)) {
    cache.set(operation.id ?? operation.text, variables, payload);
  }
}});
```

Nguồn tải trước bọc một stream do server đẩy, và đổi lỗi của stream thành kết thúc:

```js
// RelayPrefetchedResponseProvider.get (rút gọn)
return Observable.create((sink) => {
  const sub = PrefetchedStreamCache.subscribe(actorID, queryID, variables, {
    next(payload) {
      const critical = payload?.errors?.find((e) => e.severity === 'CRITICAL');
      if (critical) return sink.error(createErrorFromPayload(critical));
      payload ? sink.next(payload) : sink.complete();
    },
    error: () => sink.complete(),      // stream đứt: coi như không có
    complete: sink.complete,
  });
  return () => { sub?.unsubscribe(); PrefetchedStreamCache.clear(actorID, queryID, variables); };
});
```

## Bên trong: `ifEmpty` và hai loại lỗi

`ifEmpty` là toán tử của `RelayObservable`: đăng ký observable gốc; nếu nó phát ít nhất một giá trị thì chuyển tiếp như bình thường, còn nếu nó `complete` mà chưa phát gì thì đăng ký sang observable dự phòng. Lỗi thì không được xử lý, chuyển thẳng ra ngoài. Ghép ba nguồn bằng `ifEmpty` cho ra đúng ngữ nghĩa "thử lần lượt, dừng ở nguồn đầu tiên có dữ liệu", mà mỗi nguồn không cần biết nguồn sau là gì.

Từ đó, cách mỗi nguồn kết thúc quyết định chuỗi đi tiếp hay dừng:

- **Không có dữ liệu** → `complete()` → rơi xuống nguồn sau. Cache không có khoá, truy vấn không phải loại đọc, không có bản tải trước: đều là trường hợp này.
- **Stream tải trước đứt** → cũng `complete()`. Đây là lựa chọn có chủ ý: bản tải trước chỉ là tối ưu, hỏng thì gọi mạng như chưa từng có nó.
- **Payload có lỗi CRITICAL** → `error()` → cả chuỗi dừng, không gọi mạng. Lỗi nghiêm trọng mà server đã trả cho truy vấn này thì gọi lại nhiều khả năng ra cùng lỗi (suy luận từ cách code phân biệt hai trường hợp).

Một hệ quả ít thấy: `ifEmpty` chỉ nhìn "đã phát giá trị nào chưa". Bản tải trước dạng stream (truy vấn có `@defer`/`@stream`) phát vài phần rồi đứt thì chuỗi coi như đã có dữ liệu, kết thúc với dữ liệu thiếu và không gọi mạng bù.

Về cache, quy tắc "mutation xoá sạch" thô nhưng an toàn: cache phản hồi lưu nguyên payload theo truy vấn, không biết payload chứa những bản ghi nào, nên sau một mutation không thể biết mục nào đã cũ. Xoá hết là cách duy nhất chắc chắn đúng; danh sách được phép dành cho các mutation biết chắc không đổi gì mà truy vấn đọc lại (kiểu "đánh dấu đã xem").

Còn lớp mạng: request luôn là `POST` form-urlencoded với `doc_id` (truy vấn đã lưu trên server) hoặc `doc` (văn bản đầy đủ), `variables` dạng JSON, `fb_api_req_friendly_name` là tên truy vấn. Có file tải lên thì chuyển sang `FormData`. Mutation còn lấy `fb_api_analytics_tags` bất đồng bộ trước khi gửi, và gửi với `setSkipRetry(true)`: mutation không idempotent, gửi lại có thể thích hai lần. Truy vấn đọc dùng `retryDelays` và `fetchTimeout` từ cấu hình; hết giờ thành lỗi `NetworkTimeoutError`, payload rỗng thành `EmptyResponseError`.

## Viết lại

::: spoiler `src/lib/fetchFallbackChain.ts`: observable tối giản, ifEmpty và chuỗi ba nguồn
```ts /**
 * Lấy dữ liệu một truy vấn qua chuỗi nguồn: dữ liệu tải trước → cache → mạng, nguồn sau chỉ
 * chạy khi nguồn trước kết thúc mà chưa đưa ra giá trị nào (`ifEmpty`).
 *
 * - `Stream<T>` là một observable tối giản: `subscribe(sink)` trả hàm huỷ. Có `ifEmpty`, `concat`,
 *   `map`, `tap` vừa đủ để dựng chuỗi.
 * - `createFetchChain(sources)` trả hàm `fetch(op, variables, options)`:
 *   + nguồn tải trước chỉ dùng cho truy vấn đọc. Nó lỗi thì coi như rỗng để rơi xuống nguồn sau.
 *     Huỷ đăng ký thì xoá bản tải trước, nên mỗi bản chỉ dùng được một lần. Giá trị lấy được cũng
 *     được ghi vào cache;
 *   + cache chỉ dùng cho truy vấn đọc và bị bỏ qua khi `force` bật;
 *   + mạng: kết quả của truy vấn đọc được ghi vào cache (trừ khi là mảng nhiều phần). Kết quả của
 *     một mutation xoá sạch cache, trừ các mutation nằm trong danh sách được phép;
 *   + lỗi `CRITICAL` trong payload biến thành lỗi của stream, payload rỗng cũng vậy.
 * - Khoá cache là id của truy vấn (hoặc chính văn bản truy vấn nếu chưa có id) cộng biến.
 *
 * Ý tưởng từ createRelayFBNetworkFetchExperiment và RelayPrefetchedResponseProvider của Facebook.
 * Đây là bản viết lại, không phụ thuộc Relay.
 */

export interface Sink<T> {
  next(value: T): void;
  error(err: unknown): void;
  complete(): void;
}

export type Unsubscribe = () => void;

export class Stream<T> {
  private source: (sink: Sink<T>) => Unsubscribe | void;

  constructor(source: (sink: Sink<T>) => Unsubscribe | void) {
    this.source = source;
  }

  static empty<T>(): Stream<T> {
    return new Stream<T>((sink) => sink.complete());
  }

  static of<T>(value: T): Stream<T> {
    return new Stream<T>((sink) => {
      sink.next(value);
      sink.complete();
    });
  }

  subscribe(partial: Partial<Sink<T>>): Unsubscribe {
    let closed = false;
    let cleanup: Unsubscribe | void;
    const sink: Sink<T> = {
      next: (v) => {
        if (!closed) partial.next?.(v);
      },
      error: (e) => {
        if (closed) return;
        closed = true;
        partial.error?.(e);
        cleanup?.();
      },
      complete: () => {
        if (closed) return;
        closed = true;
        partial.complete?.();
        cleanup?.();
      },
    };
    cleanup = this.source(sink);
    if (closed) cleanup?.();
    return () => {
      if (closed) return;
      closed = true;
      cleanup?.();
    };
  }

  map<U>(fn: (v: T) => U): Stream<U> {
    return new Stream<U>((sink) => this.subscribe({ next: (v) => sink.next(fn(v)), error: sink.error, complete: sink.complete }));
  }

  tap(fn: (v: T) => void): Stream<T> {
    return this.map((v) => {
      fn(v);
      return v;
    });
  }

  concat(other: Stream<T>): Stream<T> {
    return new Stream<T>((sink) => {
      let inner: Unsubscribe | null = null;
      const outer = this.subscribe({
        next: sink.next,
        error: sink.error,
        complete: () => {
          inner = other.subscribe(sink);
        },
      });
      return () => {
        outer();
        inner?.();
      };
    });
  }

  /** Nếu stream này kết thúc mà chưa phát giá trị nào thì chuyển sang `fallback`. */
  ifEmpty(fallback: Stream<T>): Stream<T> {
    return new Stream<T>((sink) => {
      let emitted = false;
      let inner: Unsubscribe | null = null;
      const outer = this.subscribe({
        next: (v) => {
          emitted = true;
          sink.next(v);
        },
        error: sink.error,
        complete: () => {
          if (emitted) sink.complete();
          else inner = fallback.subscribe(sink);
        },
      });
      return () => {
        outer();
        inner?.();
      };
    });
  }
}

export interface Operation {
  kind: 'query' | 'mutation';
  name: string;
  id?: string;
  text?: string;
}

export interface Payload {
  data?: unknown;
  errors?: { message: string; severity?: 'CRITICAL' | 'WARNING' }[];
}

export type Variables = Record<string, unknown>;

export interface ResponseCache {
  get(key: string, variables: Variables): Payload | undefined;
  set(key: string, variables: Variables, payload: Payload): void;
  clear(): void;
}

export interface FetchSources {
  /** Bản tải trước (ví dụ server đẩy sẵn). Trả stream rỗng nếu không có. */
  prefetch?: (key: string, variables: Variables) => Stream<Payload>;
  /** Gọi khi stream tải trước bị huỷ hoặc xong, để bỏ bản đã dùng. */
  clearPrefetch?: (key: string, variables: Variables) => void;
  cache?: ResponseCache;
  /** Mạng: có thể phát nhiều phần (stream) rồi complete. */
  network: (op: Operation, variables: Variables) => Stream<Payload>;
  /** Mutation không xoá cache. */
  cacheSafeMutations?: Record<string, boolean>;
}

export interface FetchOptions {
  force?: boolean;
  onSource?: (source: 'prefetch' | 'cache' | 'network') => void;
}

export function cacheKey(op: Operation): string {
  const key = op.id ?? op.text;
  if (key == null) throw new Error('Truy vấn cần id hoặc text');
  return key;
}

export class CriticalPayloadError extends Error {}

/** Lỗi CRITICAL trong payload, hoặc payload rỗng, thành lỗi của stream. */
export function checkPayload(payload: Payload | null | undefined): Payload {
  if (!payload) throw new CriticalPayloadError('Payload rỗng');
  const critical = payload.errors?.find((e) => e.severity === 'CRITICAL');
  if (critical) throw new CriticalPayloadError(critical.message);
  return payload;
}

export function createFetchChain(sources: FetchSources) {
  return function fetch(op: Operation, variables: Variables, options: FetchOptions = {}): Stream<Payload> {
    const key = cacheKey(op);
    const isQuery = op.kind === 'query';
    const { cache } = sources;

    const prefetched: Stream<Payload> =
      isQuery && sources.prefetch
        ? new Stream<Payload>((sink) => {
            const off = sources.prefetch!(key, variables).subscribe({
              next: (p) => {
                try {
                  sink.next(checkPayload(p));
                } catch (e) {
                  sink.error(e);
                }
              },
              // Nguồn tải trước lỗi thì coi như không có, để chuỗi rơi xuống nguồn sau.
              error: () => sink.complete(),
              complete: () => sink.complete(),
            });
            return () => {
              off();
              sources.clearPrefetch?.(key, variables);
            };
          }).tap((p) => {
            options.onSource?.('prefetch');
            cache?.set(key, variables, p);
          })
        : Stream.empty();

    const cached: Stream<Payload> = new Stream<Payload>((sink) => {
      if (cache && isQuery && !options.force) {
        const hit = cache.get(key, variables);
        if (hit) {
          options.onSource?.('cache');
          sink.next(hit);
        }
      }
      sink.complete();
    });

    const network = new Stream<Payload>((sink) => {
      options.onSource?.('network');
      return sources.network(op, variables).subscribe({
        next: (p) => {
          let checked: Payload;
          try {
            checked = checkPayload(p);
          } catch (e) {
            sink.error(e);
            return;
          }
          if (cache) {
            if (!isQuery) {
              if (!sources.cacheSafeMutations?.[op.name]) cache.clear();
            } else if (!Array.isArray(checked)) {
              cache.set(key, variables, checked);
            }
          }
          sink.next(checked);
        },
        error: sink.error,
        complete: sink.complete,
      });
    });

    return prefetched.ifEmpty(cached).ifEmpty(network);
  };
}

/** Cache đơn giản theo khoá + JSON của biến. */
export class MapResponseCache implements ResponseCache {
  private map = new Map<string, Payload>();

  get size() {
    return this.map.size;
  }

  get(key: string, variables: Variables) {
    return this.map.get(key + ':' + JSON.stringify(variables));
  }

  set(key: string, variables: Variables, payload: Payload) {
    this.map.set(key + ':' + JSON.stringify(variables), payload);
  }

  clear() {
    this.map.clear();
  }
}
```
:::

## Đi qua code

- `Stream` là observable tối giản: `subscribe` trả hàm huỷ, dọn dẹp chạy cả khi `complete`, `error` lẫn khi huỷ, như `RelayObservable`. Chỉ có `map`, `tap`, `concat`, `ifEmpty`.
- `createFetchChain` nhận bốn thứ: `prefetch`, `clearPrefetch`, `cache`, `network`, cộng `cacheSafeMutations`. Bản gốc lấy chúng từ cấu hình toàn cục `RelayAPIConfig`; ở đây tiêm vào để test.
- `checkPayload` gom quy tắc "CRITICAL hoặc rỗng thì là lỗi" dùng cho cả bản tải trước lẫn mạng.
- `onSource` báo nguồn nào đang được dùng; bản gốc ghi `usedCache`/`usedPrefetcher` vào thông tin profiler.
- Đã bỏ: truy vấn live (`liveConfigId`), bọc `wrapObservableFn`, profiler, lấy analytics tags, `FormData` cho file tải lên.

## Tại sao không làm cách khác?

- **Một hàm `async` với `if/else`.** Đọc dễ, nhưng phản hồi dạng stream (nhiều phần) không vừa với một `Promise`, và huỷ giữa chừng phải tự lo. Observable xử lý cả hai.
- **Cache trong store của Relay thay vì cache phản hồi.** Relay đã có store chuẩn hoá và `fetchPolicy: 'store-or-network'`. Cache phản hồi ở lớp mạng thô hơn nhưng không cần truy vấn được chuẩn hoá xong mới dùng, và giữ được qua lúc store bị dọn (tôi đoán đây là lý do nó tồn tại song song, code không nói).
- **Vô hiệu hoá cache theo bản ghi.** Chính xác hơn xoá sạch, nhưng phải phân tích payload để biết truy vấn nào chứa bản ghi nào. Đó chính là việc store chuẩn hoá làm.
- **Thử lại mutation với khoá idempotency.** Cách đúng nếu server hỗ trợ; không có thì không thử lại là an toàn nhất.

## Edge case và cạm bẫy

- **`force` không bỏ qua bản tải trước.** Cờ `force` chỉ được kiểm ở nguồn cache. Nếu còn bản tải trước thì `force` vẫn nhận nó (suy luận từ code; có thể ở chỗ khác có kiểm thêm).
- **Bản tải trước dùng một lần.** Hàm huỷ của nó xoá bản tải trước, và hàm huỷ chạy cả khi stream kết thúc bình thường. Hai component cùng chạy một truy vấn cùng lúc: chỉ một cái lấy được bản tải trước, cái kia rơi xuống cache hoặc mạng.
- **Phản hồi dạng mảng không vào cache.** Code chỉ ghi khi payload không phải mảng. Tôi đoán mảng là dạng của phản hồi nhiều phần (batch hoặc stream), và cache chỉ giữ phản hồi đơn để không lưu nửa vời.
- **Khoá theo id hay văn bản.** Truy vấn chưa được lưu trên server dùng văn bản làm khoá, nên hai truy vấn giống nhau nhưng khác khoảng trắng là hai mục cache.
- **Xoá cache khi mutation lỗi?** `do.next` chỉ chạy khi có phản hồi; mutation lỗi mạng không xoá cache. Nhưng mutation trả payload có lỗi không nghiêm trọng vẫn là `next`, nên vẫn xoá.

## Dùng trong dự án

```ts
const cache = new MapResponseCache();
const fetchGraphQL = createFetchChain({
  cache,
  cacheSafeMutations: { MarkNotificationsSeen: true },
  prefetch: (key, vars) => fromServerPushedPayload(key, vars),   // ví dụ đọc từ <script type="application/json">
  clearPrefetch: (key, vars) => forgetServerPushedPayload(key, vars),
  network: (op, vars) => new Stream((sink) => {
    const ctrl = new AbortController();
    fetch('/graphql', { method: 'POST', body: JSON.stringify({ id: op.id, variables: vars }), signal: ctrl.signal })
      .then((r) => r.json()).then((p) => { sink.next(p); sink.complete(); }, (e) => sink.error(e));
    return () => ctrl.abort();
  }),
});
```

Với Relay thật, `Network.create((op, vars, config) => ...)` nhận đúng kiểu hàm này; chỉ cần đổi `Stream` sang `Observable` của `relay-runtime`, vốn đã có sẵn `ifEmpty`.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { createFetchChain, MapResponseCache, Stream, type Payload } from './fetchFallbackChain';

const op = { kind: 'query' as const, name: 'Q', id: '1' };
const collect = (s: Stream<Payload>) =>
  new Promise<{ values: Payload[]; error?: unknown }>((resolve) => {
    const values: Payload[] = [];
    s.subscribe({ next: (v) => values.push(v), error: (error) => resolve({ values, error }), complete: () => resolve({ values }) });
  });

describe('ifEmpty', () => {
  it('chỉ chuyển sang dự phòng khi nguồn đầu rỗng', async () => {
    expect((await collect(Stream.empty<Payload>().ifEmpty(Stream.of({ data: 1 })))).values).toEqual([{ data: 1 }]);
    expect((await collect(Stream.of({ data: 0 }).ifEmpty(Stream.of({ data: 1 })))).values).toEqual([{ data: 0 }]);
  });
});

describe('createFetchChain', () => {
  it('tải trước lỗi thì rơi xuống mạng, rồi lần sau lấy từ cache', async () => {
    let calls = 0;
    const cache = new MapResponseCache();
    const fetch = createFetchChain({
      cache,
      prefetch: () => new Stream((s) => s.error(new Error('đứt'))),
      network: () => { calls++; return Stream.of({ data: calls }); },
    });
    expect((await collect(fetch(op, {}))).values).toEqual([{ data: 1 }]);
    expect((await collect(fetch(op, {}))).values).toEqual([{ data: 1 }]);
    expect(calls).toBe(1);
  });
  it('CRITICAL dừng cả chuỗi, mutation xoá cache', async () => {
    const cache = new MapResponseCache();
    cache.set('1', {}, { data: 'cũ' });
    const fetch = createFetchChain({
      cache,
      prefetch: () => Stream.of({ errors: [{ message: 'hỏng', severity: 'CRITICAL' }] }),
      network: () => Stream.of({ data: 'ok' }),
    });
    expect((await collect(fetch(op, {}))).error).toBeInstanceOf(Error);
    await collect(fetch({ kind: 'mutation', name: 'M', id: '2' }, {}));
    expect(cache.size).toBe(0);
  });
});
```
:::

## So với thư viện và chuẩn web

- **`relay-runtime`**: `Observable` có sẵn `ifEmpty`, `do`, `concat`; `Network.create` nhận hàm fetch kiểu này; `RelayQueryResponseCache` là cache phản hồi có TTL và kích thước tối đa.
- **Apollo Client**: chuỗi link (`ApolloLink.from([...])`) cùng tinh thần; `fetchPolicy: 'cache-first'` tương ứng bước cache.
- **urql**: exchanges (`cacheExchange`, `ssrExchange`, `fetchExchange`) gần như đúng chuỗi tải trước → cache → mạng; `ssrExchange` chính là "bản server đẩy sẵn".
- **RxJS**: không có `ifEmpty` theo kiểu này; `defaultIfEmpty` chỉ phát một giá trị mặc định, muốn chuyển sang observable khác thì dùng `concat` với cờ hoặc tự viết toán tử.
- Trong series: [#85 cache Promise và dữ liệu nhúng đua với request](/blogs/facebook-promise-cache-preload-race), [#53 cache route và chờ sẵn route server đẩy](/blogs/facebook-route-cache-prefetch), [#90 phân trang connection của Relay](/blogs/facebook-relay-connection-pagination).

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
- **#238 Chuỗi nguồn dự phòng cho request Relay** (bài này)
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




