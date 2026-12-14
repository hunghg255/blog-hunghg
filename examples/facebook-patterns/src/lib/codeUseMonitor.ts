/**
 * Ghi lại nơi một đoạn code cũ (API sắp bỏ, nhánh tương thích) vẫn còn được gọi, mà không gửi dữ liệu thật.
 *
 * - `event` chỉ gồm chữ thường, số và `_`, để tên sự kiện luôn là hằng trong code chứ không ghép từ dữ liệu.
 * - Mỗi bản ghi kèm `owners`: chuỗi tên component từ nơi gọi lên gốc (bản gốc đi theo `fiber.return` của
 *   React, tối đa 1000 tầng), và có thể kèm stack.
 * - Dữ liệu đi kèm được phân loại: chuỗi giữ nguyên, số nguyên giữ nguyên, mảng thành từng phần tử tóm tắt,
 *   còn lại thành bản tóm tắt. `summarize` chỉ giữ hình dạng: object thành `{a=..., b=...}`, mảng lồng thành
 *   `[...]`, mảng dài hơn 10 chỉ giữ 5 phần tử đầu.
 * - Thêm so với bản gốc: cắt chuỗi dài (`maxString`), lấy mẫu phía client và ghi mỗi (sự kiện, owners) một lần
 *   (`dedupe`).
 *
 * Ý tưởng từ monitorCodeUse của Facebook. Đây là bản viết lại.
 */

export interface OwnerNode {
  type: unknown;
  return?: OwnerNode | null;
}

export interface CodeUseRecord {
  event: string;
  owners: string[];
  stack?: string[];
  normal: Record<string, string>;
  ints: Record<string, number>;
  vectors: Record<string, string[]>;
}

export interface MonitorDeps {
  send: (r: CodeUseRecord) => void;
  getOwner?: () => OwnerNode | null | undefined;
  getStack?: () => string[];
  random?: () => number;
  maxString?: number;
  dedupe?: boolean;
}

const nameOf = (t: unknown): string => {
  if (typeof t === 'string') return t;
  if (typeof t === 'function') return (t as { displayName?: string }).displayName || t.name || '';
  return '';
};

export function ownerChain(node: OwnerNode | null | undefined, max = 1000): string[] {
  const out: string[] = [];
  while (node && out.length < max) {
    out.push(nameOf(node.type));
    node = node.return;
  }
  return out;
}

const inner = (v: unknown): string => (Array.isArray(v) ? '[...]' : summarize(v));

export function summarize(v: unknown): string {
  if (v == null) return String(v);
  if (Array.isArray(v)) {
    if (v.length > 10) return '[' + v.slice(0, 5).map(inner).join(', ') + ', ...]';
    return '[' + v.map(inner).join(', ') + ']';
  }
  if (typeof v === 'string') return `'${v}'`;
  if (typeof v === 'object') return '{' + Object.keys(v).map((k) => k + '=...').join(', ') + '}';
  return String(v);
}

export function createCodeUseMonitor(deps: MonitorDeps) {
  const seen = new Set<string>();
  let sent = 0;
  let sampledOut = 0;
  const cut = (s: string) => (deps.maxString != null && s.length > deps.maxString ? s.slice(0, deps.maxString) + '…' : s);

  function monitor(event: string, data: Record<string, unknown> = {}, o: { sampleRate?: number; includeStack?: boolean } = {}) {
    if (!event || /[^a-z0-9_]/.test(event)) throw new Error(`Tên sự kiện không hợp lệ: ${event}`);
    const owners = ownerChain(deps.getOwner?.());
    if (deps.dedupe) {
      const key = event + '|' + owners.join('>');
      if (seen.has(key)) return false;
      seen.add(key);
    }
    if (o.sampleRate != null && o.sampleRate > 1 && (deps.random ?? Math.random)() * o.sampleRate >= 1) {
      sampledOut++;
      return false;
    }
    const r: CodeUseRecord = { event, owners, normal: {}, ints: {}, vectors: {} };
    if (o.includeStack && deps.getStack) {
      try {
        r.stack = deps.getStack();
      } catch {
        /* stack chỉ là phụ */
      }
    }
    for (const [k, v] of Object.entries(data)) {
      if (typeof v === 'string') r.normal[k] = cut(v);
      else if (typeof v === 'number' && (v | 0) === v) r.ints[k] = v;
      else if (Array.isArray(v)) r.vectors[k] = v.map((x) => cut(summarize(x)));
      else r.normal[k] = cut(summarize(v));
    }
    deps.send(r);
    sent++;
    return true;
  }

  return {
    monitor,
    get sent() {
      return sent;
    },
    get sampledOut() {
      return sampledOut;
    },
  };
}
