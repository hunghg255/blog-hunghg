/**
 * Viết lại ý tưởng của `JSONPTransport` và `FetchStreamTransport` (facebook.com): một request mà máy
 * chủ có thể trả lời NHIỀU LẦN (từng mảnh trang, từng lô dữ liệu), qua ba cách vận chuyển chung một giao
 * diện `send / on('response') / abort / hasFinished`.
 * - JSONP: chèn thẻ `<script src="...&__adt=<id>">`; script trả về gọi `respond(id, payload, keepOpen)`;
 * - iframe: đặt `src` của một iframe ẩn; trang trong iframe gọi `parent...respond(id, json, keepOpen)`;
 *   dữ liệu từ iframe được `JSON.parse(JSON.stringify(...))` để tách khỏi realm của iframe; iframe tải xong
 *   mà chưa có phản hồi nào thì coi như lỗi và huỷ;
 * - fetch stream: đọc `response.body` tới từng dấu phân cách, mỗi khối là JSON `{ content, finished }`.
 * Sổ đăng ký toàn cục giữ request còn sống theo id; `respond` không có `keepOpen` thì xoá khỏi sổ, và đó
 * là dấu hiệu "xong".
 * Khác bản gốc: DOM đi qua một `host` để test được; sự kiện bằng `on()` thay vì ArbiterMixin; bộ đọc khối
 * là async generator; khối đầu là HTML thì báo lỗi thay vì `eval` các thẻ script trong đó.
 */

export type TransportKind = 'jsonp' | 'iframe';
export type TransportEvent = { type: 'response'; payload: unknown } | { type: 'abort' };
export type TransportListener = (e: TransportEvent) => void;

export interface TransportHost {
  /** Chèn một thẻ script (JSONP). */
  injectScript(src: string): void;
  /** Tạo iframe ẩn, gọi `onload` khi nó tải xong. */
  createFrame(name: string, src: string, onload: () => void): { remove(): void };
  /** Mặc định `setTimeout(fn, 0)`. */
  defer?(fn: () => void): void;
}

let nextId = 2; // bản gốc bắt đầu từ 2
const live = new Map<number, MultiResponseTransport>();

/** Tách dữ liệu khỏi realm của iframe: chuỗi thì parse, object thì sao chép sâu qua JSON. */
export function cloneFromOtherRealm(v: unknown): unknown {
  return typeof v === 'string' ? JSON.parse(v) : JSON.parse(JSON.stringify(v));
}

export function liveTransportIds(): number[] {
  return [...live.keys()];
}

export class MultiResponseTransport {
  readonly id: number;
  readonly kind: TransportKind;
  readonly uri: string;
  private readonly host: TransportHost;
  private readonly listeners = new Set<TransportListener>();
  private hasResponse = false;
  private aborted = false;
  private frame: { remove(): void } | null = null;

  constructor(kind: TransportKind, uri: string, host: TransportHost) {
    this.kind = kind;
    this.uri = uri;
    this.host = host;
    this.id = nextId++;
    live.set(this.id, this);
  }

  on(fn: TransportListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  get finished(): boolean {
    return !live.has(this.id);
  }

  requestURI(): string {
    const sep = this.uri.includes('?') ? '&' : '?';
    return `${this.uri}${sep}__a=1&__adt=${this.id}&__req=jsonp_${this.id}`;
  }

  send(): void {
    const src = this.requestURI();
    const defer = this.host.defer ?? ((fn: () => void) => void setTimeout(fn, 0));
    if (this.kind === 'jsonp') {
      defer(() => this.host.injectScript(src));
    } else {
      this.frame = this.host.createFrame(`transport_frame_${this.id}`, src, () => this.checkForErrors());
    }
  }

  abort(): void {
    if (this.aborted) return;
    this.aborted = true;
    this.cleanup();
    live.delete(this.id);
    this.emit({ type: 'abort' });
  }

  /** Gọi bởi script JSONP hoặc trang trong iframe. */
  static respond(id: number, payload: unknown, keepOpen = false): boolean {
    const t = live.get(id);
    if (!t) return false; // đã xong hoặc đã huỷ: bỏ qua
    t.hasResponse = true;
    if (!keepOpen) live.delete(id);
    const data = t.kind === 'iframe' ? cloneFromOtherRealm(payload) : payload;
    t.emit({ type: 'response', payload: data });
    if (t.finished) (t.host.defer ?? ((fn: () => void) => void setTimeout(fn, 0)))(() => t.cleanup());
    return true;
  }

  private checkForErrors(): void {
    if (!this.hasResponse) this.abort();
  }

  private cleanup(): void {
    this.frame?.remove();
    this.frame = null;
  }

  private emit(e: TransportEvent): void {
    for (const fn of [...this.listeners]) fn(e);
  }
}

/** Đọc luồng byte tới từng dấu phân cách (như StreamBlockReader.readUntilStringOrEnd). */
export async function* readBlocks(body: ReadableStream<Uint8Array>, delim: string): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    let i: number;
    while ((i = buf.indexOf(delim)) !== -1) {
      yield buf.slice(0, i);
      buf = buf.slice(i + delim.length);
    }
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
  }
  buf += decoder.decode();
  if (buf) yield buf;
}

export type StreamEvent =
  | { type: 'response'; payload: unknown; finished: boolean }
  | { type: 'html'; text: string }
  | { type: 'abort'; reason: string };

/** Đọc các khối JSON `{ content, finished }`; dừng khi `finished`, khi hết luồng hoặc khi bị huỷ. */
export async function consumeStream(
  body: ReadableStream<Uint8Array>,
  delim: string,
  onEvent: (e: StreamEvent) => void,
  signal?: { aborted: boolean },
): Promise<number> {
  let n = 0;
  let first = true;
  try {
    for await (const block of readBlocks(body, delim)) {
      if (signal?.aborted) return n;
      if (first && block.trimStart().startsWith('<')) {
        onEvent({ type: 'html', text: block });
        return n;
      }
      first = false;
      const parsed = JSON.parse(block) as { content: unknown; finished?: boolean };
      n++;
      onEvent({ type: 'response', payload: parsed.content, finished: !!parsed.finished });
      if (parsed.finished) return n;
    }
  } catch (err) {
    onEvent({ type: 'abort', reason: String(err) });
  }
  return n;
}

/** Tạo luồng byte từ các chuỗi, mỗi chuỗi cách nhau `ms` (để demo và test). */
export function streamFromChunks(chunks: string[], ms = 0): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  let i = 0;
  return new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      if (i >= chunks.length) return ctrl.close();
      if (ms) await new Promise((r) => setTimeout(r, ms));
      ctrl.enqueue(enc.encode(chunks[i++]));
    },
  });
}
