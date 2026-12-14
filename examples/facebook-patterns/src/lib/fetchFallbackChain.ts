/**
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
