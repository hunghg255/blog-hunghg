/**
 * Một bộ lắng nghe sự kiện cho cả trang, đọc hành vi từ thuộc tính HTML:
 * - link có `rel` thuộc một trong bốn kiểu (async, dialog, theater, toggle) được định tuyến
 *   tới module tương ứng, module chỉ tải khi có người bấm lần đầu;
 * - thuộc tính `data-onclick` (và `data-onmouseover`, `data-onfocus`…) chứa JSON
 *   [module, phương thức, ...tham số], tải module rồi gọi; `{__elem:1}` và `{__event:1}` trong
 *   tham số được thay bằng phần tử và sự kiện thật;
 * - tooltip, hovercard chỉ xử lý nếu chuột vẫn còn ở chỗ cũ khi module tải xong;
 * - vùng HTML do server render mà React chưa hydrate thì sự kiện được xếp hàng, hydrate xong phát lại.
 * Ý tưởng từ Primer, PrimerInlineHandlers và ReactServerPrimer của Facebook.
 * Đây là bản viết lại, không phải mã của Meta.
 */

/** Phần tối thiểu của một nút DOM mà các hàm ở đây cần. `Element` thật thoả mãn. */
export interface PNode {
  parentNode: PNode | null;
  previousSibling?: PNode | null;
  nodeName?: string;
  getAttribute?(name: string): string | null;
}

export type Loader = (moduleName: string) => Promise<Record<string, unknown>>;

/** Đi lên tổ tiên, kể cả chính nút, tìm nút đầu tiên thoả điều kiện. */
export function closest(node: PNode | null, pred: (n: PNode) => boolean): PNode | null {
  for (let n = node; n; n = n.parentNode) if (pred(n)) return n;
  return null;
}

export const attr = (n: PNode | null, name: string) => n?.getAttribute?.(name) ?? null;
export const byAttribute = (n: PNode | null, name: string) => closest(n, (x) => !!attr(x, name));
export const byTag = (n: PNode | null, tag: string) => closest(n, (x) => x.nodeName?.toUpperCase() === tag);

// ---------- Định tuyến click trên link ----------

export const ROUTED_REL = /async(?:-post)?|dialog(?:-post)?|theater|toggle/;

export type ClickRoute =
  | { kind: 'ignore'; reason: 'right-button' | 'modified-ajaxify' }
  | { kind: 'dialog' | 'async' | 'theater' | 'toggle'; url: string | null; post: boolean }
  | { kind: 'default'; url: string | null };

export interface ClickInfo {
  button?: number;
  which?: number;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
}

/**
 * Quyết định một click trên link đi đâu. Hàm thuần, không chạm DOM ngoài việc đọc thuộc tính.
 * - Nút phải (button >= 2) bị bỏ qua từ đầu.
 * - Link có cả `ajaxify` lẫn `href` thật: click giữa hoặc giữ phím bổ trợ thì để trình duyệt mở
 *   tab mới theo `href`, không chạy đường ajax.
 * - URL dùng cho ajax ưu tiên `ajaxify`, sau đó `href`.
 */
export function routeLinkClick(link: PNode, ev: ClickInfo, relOverride?: string): ClickRoute {
  if ((ev.button ?? 0) >= 2) return { kind: 'ignore', reason: 'right-button' };
  const ajaxify = attr(link, 'ajaxify');
  const href = attr(link, 'href');
  const url = ajaxify || href;
  if (ajaxify && href && !/#$/.test(href)) {
    const middle = ev.which === 2 || ev.button === 1;
    const modified = !!(ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey);
    if (middle || modified) return { kind: 'ignore', reason: 'modified-ajaxify' };
  }
  const rel = relOverride ?? attr(link, 'rel') ?? '';
  const m = rel.match(ROUTED_REL)?.[0];
  if (!m) return { kind: 'default', url };
  const kind = m.replace('-post', '') as 'dialog' | 'async' | 'theater' | 'toggle';
  return { kind, url, post: m.endsWith('-post') };
}

// ---------- data-on* : JSON khai báo lời gọi ----------

export interface HandlerSpec {
  moduleName: string;
  methodName: string;
  args: unknown[];
  /** Khoá logic: lời gọi mới cùng khoá huỷ lời gọi cũ chưa tải xong. */
  logicalKey?: string;
}

/** Chấp nhận hai dạng: mảng `[mod, meth, ...args]` hoặc đối tượng `{k, mod, meth, a}`. */
export function parseHandlers(json: string): HandlerSpec[] {
  const list = JSON.parse(json) as unknown;
  if (!Array.isArray(list)) throw new Error('data-on* phải là một mảng các lời gọi');
  return list.map((item) => {
    if (Array.isArray(item)) {
      const [moduleName, methodName, ...args] = item as [string, string, ...unknown[]];
      return { moduleName, methodName, args };
    }
    const o = item as { k?: string; mod: string; meth: string; a?: unknown[] };
    return { moduleName: o.mod, methodName: o.meth, args: o.a ?? [], logicalKey: o.k };
  });
}

/** Thay `{__elem: …}` bằng phần tử và `{__event: …}` bằng sự kiện, đệ quy, trả về bản sao. */
export function substitute(value: unknown, elem: unknown, event: unknown): unknown {
  if (Array.isArray(value)) return value.map((v) => substitute(v, elem, event));
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if (o.__elem) return elem;
    if (o.__event) return event;
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(o)) out[k] = substitute(o[k], elem, event);
    return out;
  }
  return value;
}

export interface InlineRunnerOptions {
  load: Loader;
  /** Báo số lời gọi đang chờ tải trên một phần tử, để thêm hoặc bỏ lớp "đang tải". */
  onBusy?: (el: PNode, pending: number) => void;
  /** Phần tử nhận trạng thái bận; mặc định là chính phần tử mang thuộc tính. */
  busyTarget?: (el: PNode) => PNode;
  onError?: (err: unknown, spec: HandlerSpec) => void;
}

export interface InlineRunner {
  /** Chạy mọi `data-on<type>` từ nút đích lên tổ tiên. Trả về true nếu có ít nhất một lời gọi. */
  run(target: PNode, event: unknown, type: string): boolean;
  /** Promise của mọi lời gọi đang chờ, để test hoặc demo đợi. */
  idle(): Promise<void>;
  pending(el: PNode): number;
}

export function createInlineRunner(opts: InlineRunnerOptions): InlineRunner {
  const busy = new Map<PNode, number>();
  const cancelByKey = new Map<string, () => void>();
  const inflight = new Set<Promise<void>>();

  const bump = (el: PNode, d: number) => {
    const n = (busy.get(el) ?? 0) + d;
    if (n <= 0) busy.delete(el);
    else busy.set(el, n);
    opts.onBusy?.(el, Math.max(n, 0));
  };

  const runOne = (el: PNode, event: unknown, spec: HandlerSpec) => {
    const target = opts.busyTarget?.(el) ?? el;
    let cancelled = false;
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      bump(target, -1);
    };
    if (spec.logicalKey != null) {
      cancelByKey.get(spec.logicalKey)?.();
      cancelByKey.set(spec.logicalKey, () => {
        cancelled = true;
        done();
      });
    }
    const args = substitute(spec.args, el, event) as unknown[];
    const p = opts
      .load(spec.moduleName)
      .then((mod) => {
        if (cancelled) return;
        done();
        if (spec.logicalKey != null) cancelByKey.delete(spec.logicalKey);
        const fn = mod[spec.methodName];
        if (typeof fn !== 'function') throw new Error(`${spec.moduleName}.${spec.methodName} không phải hàm`);
        fn.apply(mod, args);
      })
      .catch((err) => {
        done();
        opts.onError?.(err, spec);
      })
      .finally(() => inflight.delete(p));
    inflight.add(p);
  };

  return {
    run(target, event, type) {
      const name = `data-on${type}`;
      let el = byAttribute(target, name);
      if (!el) return false;
      while (el) {
        const specs = parseHandlers(attr(el, name)!);
        const t = opts.busyTarget?.(el) ?? el;
        bump(t, specs.length);
        for (const spec of specs) runOne(el, event, spec);
        el = byAttribute(el.parentNode, name);
      }
      return true;
    },
    async idle() {
      while (inflight.size) await Promise.allSettled([...inflight]);
    },
    pending: (el) => busy.get(el) ?? 0,
  };
}

// ---------- Hover: chỉ xử lý nếu chuột vẫn còn đó ----------

export interface HoverGate {
  /** Gọi trong mouseover với nút đang dưới chuột. */
  over(node: PNode | null): void;
  /** Gọi trong mouseout với `relatedTarget` (nút chuột vừa đi tới). */
  out(related: PNode | null): void;
  current(): PNode | null;
  /** Tải module rồi chạy `then`, nhưng chỉ khi nút dưới chuột chưa đổi. */
  whenStill<T>(load: () => Promise<T>, then: (mod: T) => void): Promise<boolean>;
}

export function createHoverGate(): HoverGate {
  let cur: PNode | null = null;
  return {
    over: (n) => void (cur = n),
    out: (n) => void (cur = n),
    current: () => cur,
    async whenStill(load, then) {
      const at = cur;
      const mod = await load();
      if (cur !== at) return false;
      then(mod);
      return true;
    },
  };
}

// ---------- Phát lại sự kiện cho vùng chưa hydrate ----------

export interface ReplayQueue {
  /** Tìm điểm gắn (`data-sr-before`) gần nhất ở phía trước hoặc phía trên. */
  findMount(node: PNode | null): PNode | null;
  /** Xếp một lần phát lại; lần đầu cho một điểm gắn sẽ gọi `requestHydrate`. Trả về false nếu không có điểm gắn. */
  queue(node: PNode, replay: () => void): boolean;
  /** React báo đã hydrate xong điểm gắn: phát lại theo đúng thứ tự rồi xoá hàng. */
  hydrated(mount: PNode): number;
  size(mount: PNode): number;
}

export function createReplayQueue(requestHydrate: (mount: PNode) => void, mountAttr = 'data-sr-before'): ReplayQueue {
  const q = new Map<PNode, Array<() => void>>();
  const findMount = (node: PNode | null) => {
    let n = node;
    while (n) {
      if (attr(n, mountAttr)) return n;
      n = n.previousSibling ?? n.parentNode;
    }
    return null;
  };
  return {
    findMount,
    queue(node, replay) {
      const mount = findMount(node);
      if (!mount) return false;
      let list = q.get(mount);
      const first = !list;
      if (!list) q.set(mount, (list = []));
      list.push(replay);
      if (first) requestHydrate(mount);
      return true;
    },
    hydrated(mount) {
      const list = q.get(mount) ?? [];
      q.delete(mount);
      for (const fn of list) fn();
      return list.length;
    },
    size: (mount) => q.get(mount)?.length ?? 0,
  };
}

/** Tạo bản sao một sự kiện DOM để phát lại, giống cách `new event.constructor(type, event)`. */
export function cloneEvent(ev: Event): Event {
  const Ctor = ev.constructor as new (type: string, init: Event) => Event;
  return new Ctor(ev.type, ev);
}
