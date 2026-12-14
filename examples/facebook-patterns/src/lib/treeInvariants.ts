/**
 * Kiểm tra một cây khối lưu phẳng (Map khoá → khối) mà mỗi khối giữ con trỏ tới cha, danh sách con, anh
 * liền trước và em liền sau: mọi con trỏ phải có con trỏ ngược khớp, và cả cây phải nối thành một.
 *
 * - `checkBlock`: cha có mình trong danh sách con; mọi con trỏ cha về mình; anh trỏ "em" về mình và em
 *   trỏ "anh" về mình; anh và em không cùng một khối; khối có chữ thì không có con (chỉ lá mới có chữ).
 * - `checkConnected`: đúng một khối không có cha và không có anh (khối đầu tiên); đi theo thứ tự tài
 *   liệu (con đầu, rồi em, hết em thì quay về em của tổ tiên) phải gặp đủ mọi khối.
 * - `checkTree`: mọi khối hợp lệ rồi mới kiểm tra nối liền.
 * - Trả lý do (chuỗi) thay vì `false` + cảnh báo trong console.
 * - Bản gốc tra khối theo khoá rồi gọi phương thức luôn, nên một con trỏ tới khoá không tồn tại làm nó
 *   ném lỗi thay vì trả "không hợp lệ"; ở đây đó là một lý do. Bản gốc chạy `isConnectedTree` một mình
 *   trên cây có vòng anh em thì lặp mãi; ở đây có tập đã thăm.
 *
 * Ý tưởng từ DraftTreeInvariants của Draft.js (MIT). Đây là bản viết lại.
 */

export interface TreeBlock {
  key: string;
  text: string;
  parent: string | null;
  children: string[];
  prev: string | null;
  next: string | null;
}

export type BlockMap = Map<string, TreeBlock>;

export function checkBlock(b: TreeBlock, map: BlockMap): string | null {
  const k = b.key;
  if (b.parent != null) {
    const p = map.get(b.parent);
    if (!p) return `${k}: cha ${b.parent} không tồn tại`;
    if (!p.children.includes(k)) return `${k}: thiếu con trỏ cha → con`;
  }
  for (const ck of b.children) {
    const c = map.get(ck);
    if (!c) return `${k}: con ${ck} không tồn tại`;
    if (c.parent !== k) return `${k}: thiếu con trỏ con → cha`;
  }
  if (b.prev != null) {
    const p = map.get(b.prev);
    if (!p) return `${k}: anh ${b.prev} không tồn tại`;
    if (p.next !== k) return `${k}: anh không trỏ em về mình`;
  }
  if (b.next != null) {
    const n = map.get(b.next);
    if (!n) return `${k}: em ${b.next} không tồn tại`;
    if (n.prev !== k) return `${k}: em không trỏ anh về mình`;
  }
  if (b.prev != null && b.prev === b.next) return `${k}: vòng hai nút`;
  if (b.text !== '' && b.children.length > 0) return `${k}: lá có con`;
  return null;
}

/** Thứ tự tài liệu từ khối đầu tiên; dừng khi gặp lại một khối hoặc con trỏ hỏng. */
export function walk(map: BlockMap): { order: string[]; error: string | null } {
  const firsts = [...map.values()].filter((b) => b.parent == null && b.prev == null);
  if (firsts.length !== 1) return { order: [], error: `có ${firsts.length} khối đầu tiên, cần đúng 1` };
  const order: string[] = [];
  const seen = new Set<string>();
  const stack: string[] = [];
  let key: string | null | undefined = firsts[0].key;
  while (key != null) {
    if (seen.has(key)) return { order, error: `gặp lại ${key}: có vòng` };
    seen.add(key);
    order.push(key);
    const b = map.get(key);
    if (!b) return { order, error: `khối ${key} không tồn tại` };
    if (b.children.length > 0) {
      if (b.next != null) stack.unshift(b.next);
      const first = b.children.map((c) => map.get(c)).find((c) => c && c.prev == null);
      if (!first) return { order, error: `${key} không có con đầu` };
      key = first.key;
    } else key = b.next != null ? b.next : stack.shift();
  }
  return { order, error: null };
}

export function checkConnected(map: BlockMap): string | null {
  const { order, error } = walk(map);
  if (error) return error;
  if (order.length !== map.size) return `đi được ${order.length} khối, cây có ${map.size}`;
  return null;
}

export function checkTree(map: BlockMap): string | null {
  for (const b of map.values()) {
    const r = checkBlock(b, map);
    if (r) return r;
  }
  return checkConnected(map);
}

export interface Nested {
  key: string;
  text?: string;
  children?: Nested[];
}

/** Dựng Map phẳng có đủ con trỏ từ cây lồng nhau (danh sách khối gốc). */
export function fromNested(roots: Nested[]): BlockMap {
  const map: BlockMap = new Map();
  const add = (list: Nested[], parent: string | null) => {
    list.forEach((n, i) => {
      map.set(n.key, {
        key: n.key,
        text: n.children?.length ? '' : (n.text ?? ''),
        parent,
        children: (n.children ?? []).map((c) => c.key),
        prev: i > 0 ? list[i - 1].key : null,
        next: i < list.length - 1 ? list[i + 1].key : null,
      });
      add(n.children ?? [], n.key);
    });
  };
  add(roots, null);
  return map;
}
