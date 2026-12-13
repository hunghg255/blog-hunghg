/**
 * Gom ngữ cảnh log từ cây DOM khi người dùng bấm:
 * - mỗi phần tử có thể khai báo một mẩu JSON trong `data-<khoá>` (ví dụ `data-ft`), đi từ nút được
 *   bấm lên gốc và gộp lại: khoá trùng thì nút gần nhất thắng;
 * - riêng vài khoá được cộng dồn thay vì ghi đè (ví dụ một chuỗi mã cho biết đã đi qua những khối nào),
 *   nối theo thứ tự từ gần tới xa bằng ký tự phân cách riêng của từng khoá;
 * - popup, menu thường được render ở cuối `<body>`, xa phần tử mở ra nó. Nếu một phần tử có
 *   `data-ownerid`, đi lên sẽ nhảy về phần tử chủ thay vì cha DOM, nên ngữ cảnh không bị đứt.
 * Ý tưởng từ collectDataAttributes, getContextualParent và DataAttributeUtils của Facebook.
 * Đây là bản viết lại, không phải mã của Meta.
 */

export interface CNode {
  parentNode: CNode | null;
  getAttribute?(name: string): string | null;
}

export type Lookup = (id: string) => CNode | null;

/** Một bước đi lên: theo `data-ownerid` nếu có, không thì cha DOM. */
export function contextualParent(node: CNode, lookup: Lookup, ownerAttr = 'data-ownerid'): CNode | null {
  const owner = node.getAttribute?.(ownerAttr);
  if (owner) {
    const o = lookup(owner);
    if (o) return o;
  }
  return node.parentNode;
}

export interface CollectOptions {
  /** Các khoá JSON cần gom, ví dụ `['ft', 'gt']` ứng với `data-ft`, `data-gt`. */
  keys: string[];
  /** Thuộc tính thô (không phải JSON) cần lấy, nút gần nhất thắng. */
  plain?: string[];
  /** Khoá được cộng dồn và ký tự nối, ví dụ `{ tn: '', path: ',' }`. */
  accumulate?: Record<string, string>;
  lookup: Lookup;
  /** Giới hạn số bước để không lặp vô hạn nếu `data-ownerid` trỏ vòng. */
  maxSteps?: number;
  onBadJson?: (attr: string, raw: string) => void;
}

export interface Collected {
  /** Một bảng cho mỗi khoá JSON. */
  json: Record<string, Record<string, unknown>>;
  plain: Record<string, string>;
  steps: number;
}

export function collectContext(start: CNode | null, opts: CollectOptions): Collected {
  const acc = opts.accumulate ?? {};
  const json: Record<string, Record<string, unknown>> = {};
  const lists: Record<string, Record<string, unknown[]>> = {};
  for (const k of opts.keys) {
    json[k] = {};
    lists[k] = {};
  }
  const plain: Record<string, string> = {};
  const seen = new Set<CNode>();
  const max = opts.maxSteps ?? 200;
  let steps = 0;

  for (let n = start; n && steps < max && !seen.has(n); n = contextualParent(n, opts.lookup)) {
    seen.add(n);
    steps++;
    if (!n.getAttribute) continue;
    for (const k of opts.keys) {
      const raw = n.getAttribute(`data-${k}`);
      if (!raw) continue;
      let obj: Record<string, unknown>;
      try {
        obj = JSON.parse(raw);
      } catch {
        opts.onBadJson?.(`data-${k}`, raw);
        continue;
      }
      for (const [field, value] of Object.entries(obj)) {
        if (field in acc) (lists[k][field] ??= []).push(value);
        else if (!(field in json[k])) json[k][field] = value;
      }
    }
    for (const a of opts.plain ?? []) {
      const v = n.getAttribute(a);
      if (v && !(a in plain)) plain[a] = v;
    }
  }
  for (const k of opts.keys) for (const [field, list] of Object.entries(lists[k])) json[k][field] = list.join(acc[field]);
  return { json, plain, steps };
}
