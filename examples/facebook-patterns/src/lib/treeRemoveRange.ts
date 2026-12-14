/**
 * Xoá một vùng chọn trong tài liệu dạng cây khối (mỗi khối có cha, danh sách con, anh trước, em sau),
 * như chế độ cây của Draft.js.
 *
 * - Chữ: khối đầu giữ phần trước điểm đầu, nối với phần sau điểm cuối của khối cuối.
 * - Khối: mọi khối từ sau khối đầu tới hết khối cuối bị xoá, trừ các khối phải giữ vì còn con cháu
 *   nằm ngoài vùng (tổ tiên của khối cuối khi khối cuối còn em, tổ tiên của khối "phân cách" kế tiếp).
 * - Sau khi xoá, các con trỏ cha/con/anh/em quanh chỗ cắt trỏ vào khối không còn, nên phải nối lại.
 * - Trường hợp riêng: Backspace ở đầu con đầu tiên (vùng từ đầu khối cha rỗng tới đầu con đầu) thì
 *   chỉ xoá khối cha và đưa các con lên một bậc.
 *
 * `removeRangeLikeDraft` chuyển gần như từng bước từ removeRangeFromContentState của Draft.js
 * (giấy phép MIT), trên Map thường thay cho Immutable, bỏ phần metadata từng ký tự.
 * `removeRange` là bản sửa: làm các bước xoá như trên rồi dựng lại mọi liên kết anh/em từ danh sách con.
 * `checkTree` liệt kê các con trỏ không khớp, để thấy chỗ khác nhau giữa hai bản.
 */

export interface Block {
  key: string;
  text: string;
  parent: string | null;
  children: string[];
  prevSibling: string | null;
  nextSibling: string | null;
}

/** Thứ tự chèn của Map là thứ tự tài liệu (cha trước con, duyệt sâu trước). */
export type BlockMap = Map<string, Block>;

export interface Range {
  startKey: string;
  startOffset: number;
  endKey: string;
  endOffset: number;
}

export interface RemoveResult {
  blocks: BlockMap;
  caret: { key: string; offset: number };
}

type Patch = (b: Block) => Block;

function patch(key: string | null | undefined, m: BlockMap, fn: Patch): void {
  if (!key) return;
  const b = m.get(key);
  if (!b) return;
  m.set(key, fn(b));
}

export function ancestorsOf(key: string | null, m: BlockMap): string[] {
  const out: string[] = [];
  if (!key) return out;
  let b = m.get(key);
  while (b && b.parent) {
    out.push(b.parent);
    b = m.get(b.parent);
  }
  return out;
}

/** Khối "phân cách" kế tiếp: em của khối, hoặc em của tổ tiên gần nhất có em. */
export function nextDelimiterKey(block: Block, m: BlockMap): string | null {
  if (block.nextSibling) return block.nextSibling;
  let b = block.parent ? m.get(block.parent) : undefined;
  while (b && !b.nextSibling) b = b.parent ? m.get(b.parent) : undefined;
  return b ? b.nextSibling : null;
}

function delimiterChain(block: Block, m: BlockMap): string[] {
  const out: string[] = [];
  let k = nextDelimiterKey(block, m);
  while (k && m.get(k)) {
    const b = m.get(k)!;
    out.push(k);
    k = b.parent ? nextDelimiterKey(b, m) : null;
  }
  return out;
}

/** Đi theo em trong bản cũ cho tới khối còn tồn tại trong bản mới. */
function nextAlive(b: Block, now: BlockMap, before: BlockMap): string | null {
  let k = before.get(b.key)?.nextSibling ?? null;
  while (k && !now.get(k)) k = before.get(k)?.nextSibling ?? null;
  return k;
}

function prevAlive(b: Block, now: BlockMap, before: BlockMap): string | null {
  let k = before.get(b.key)?.prevSibling ?? null;
  while (k && !now.get(k)) k = before.get(k)?.prevSibling ?? null;
  return k;
}

function relink(now: BlockMap, before: BlockMap): Patch {
  return (b) => ({ ...b, nextSibling: nextAlive(b, now, before), prevSibling: prevAlive(b, now, before) });
}

function relinkWithChildren(now: BlockMap, before: BlockMap): Patch {
  return (b) => ({ ...relink(now, before)(b), children: b.children.filter((c) => now.get(c)) });
}

/** Bước sửa liên kết của Draft.js: chỉ đụng các khối quanh chỗ cắt. */
function updateTreeLikeDraft(afterDelete: BlockMap, start: Block, end: Block, before: BlockMap): BlockMap {
  const e = new Map(afterDelete);
  patch(start.key, e, relink(e, before));
  patch(end.key, e, relink(e, before));
  for (const k of ancestorsOf(start.key, before)) patch(k, e, relinkWithChildren(e, before));
  patch(start.nextSibling, e, (b) => ({ ...b, prevSibling: start.prevSibling }));
  patch(start.prevSibling, e, (b) => ({ ...b, nextSibling: nextAlive(b, e, before) }));
  patch(end.nextSibling, e, (b) => ({ ...b, prevSibling: prevAlive(b, e, before) }));
  patch(end.prevSibling, e, (b) => ({ ...b, nextSibling: end.nextSibling }));
  for (const k of ancestorsOf(end.key, before)) patch(k, e, relinkWithChildren(e, before));
  for (const k of delimiterChain(end, before)) patch(k, e, relink(e, before));

  // Backspace ở đầu con đầu tiên: khối cha đã bị xoá, đưa các con lên
  if (afterDelete.get(start.key) == null && afterDelete.get(end.key) != null && end.parent === start.key && end.prevSibling == null) {
    const prev = start.prevSibling;
    patch(end.key, e, (b) => ({ ...b, prevSibling: prev }));
    patch(prev, e, (b) => ({ ...b, nextSibling: end.key }));
    const prevBlock = prev ? afterDelete.get(prev) : null;
    const newParent = prevBlock ? prevBlock.parent : null; // lấy cha của anh trước, không phải cha của khối bị xoá
    for (const c of start.children) patch(c, e, (b) => ({ ...b, parent: newParent }));
    if (newParent != null) {
      const p = afterDelete.get(newParent)!; // đọc từ bản trước khi sửa: danh sách con vẫn còn khối bị xoá
      patch(newParent, e, (b) => ({ ...b, children: p.children.concat(start.children) }));
    }
    patch(
      start.children.find((c) => afterDelete.get(c)!.nextSibling === null),
      e,
      (b) => ({ ...b, nextSibling: start.nextSibling }),
    );
  }
  return e;
}

function cutText(start: Block, end: Block, r: Range): string {
  return start === end
    ? start.text.slice(0, r.startOffset) + start.text.slice(r.endOffset)
    : start.text.slice(0, r.startOffset) + end.text.slice(r.endOffset);
}

/** Tính tập khối bị xoá (null) và khối đầu đã cắt chữ, giống phần đầu của bản Draft.js. */
function deletions(m: BlockMap, r: Range, tree: boolean): { updates: Map<string, Block | null>; firstChildBackspace: boolean } {
  const start = m.get(r.startKey)!;
  const end = m.get(r.endKey)!;
  const keep: string[] = [];
  if (tree) {
    const up = ancestorsOf(r.endKey, m);
    if (end.nextSibling) keep.push(...up);
    if (end.children.length) keep.push(...up, r.endKey);
    keep.push(...ancestorsOf(nextDelimiterKey(end, m), m));
  }
  const merged: Block = { ...start, text: cutText(start, end, r) };
  const firstChildBackspace =
    tree && r.startOffset === 0 && r.endOffset === 0 && end.parent === r.startKey && end.prevSibling == null;
  const updates = new Map<string, Block | null>();
  if (firstChildBackspace) {
    updates.set(r.startKey, null);
    return { updates, firstChildBackspace };
  }
  let inside = false;
  for (const k of m.keys()) {
    if (k === r.startKey) inside = true;
    if (k === r.endKey) break;
    if (inside && !keep.includes(k)) updates.set(k, null);
  }
  updates.set(r.endKey, null);
  updates.set(r.startKey, merged); // khối đầu luôn còn, mang chữ đã nối
  return { updates, firstChildBackspace };
}

function applyUpdates(m: BlockMap, updates: Map<string, Block | null>): BlockMap {
  const out: BlockMap = new Map();
  for (const [k, b] of m) {
    const u = updates.has(k) ? updates.get(k) : b;
    if (u) out.set(k, u);
  }
  return out;
}

function isCollapsed(r: Range): boolean {
  return r.startKey === r.endKey && r.startOffset === r.endOffset;
}

export function removeRangeLikeDraft(m: BlockMap, r: Range, tree = true): RemoveResult {
  if (isCollapsed(r)) return { blocks: m, caret: { key: r.startKey, offset: r.startOffset } };
  const start = m.get(r.startKey)!;
  const end = m.get(r.endKey)!;
  let out = applyUpdates(m, deletions(m, r, tree).updates);
  if (tree && start !== end) out = updateTreeLikeDraft(out, start, end, m);
  // giống bản gốc: con trỏ đặt ở khối đầu, kể cả khi khối đầu vừa bị xoá (trường hợp Backspace đầu con)
  return { blocks: out, caret: { key: r.startKey, offset: r.startOffset } };
}

/** Bản sửa: xoá như trên, đưa con lên đúng chỗ của cha, rồi dựng lại liên kết anh/em từ danh sách con. */
export function removeRange(m: BlockMap, r: Range, tree = true): RemoveResult {
  if (isCollapsed(r)) return { blocks: m, caret: { key: r.startKey, offset: r.startOffset } };
  const start = m.get(r.startKey)!;
  const { updates, firstChildBackspace } = deletions(m, r, tree);
  let out = applyUpdates(m, updates);
  if (!tree) return { blocks: out, caret: { key: r.startKey, offset: r.startOffset } };

  out = new Map([...out].map(([k, b]) => [k, { ...b, children: [...b.children] }]));
  if (firstChildBackspace) {
    // các con của khối cha bị xoá thế vào đúng vị trí của nó, dưới cha của nó
    for (const c of start.children) patch(c, out, (b) => ({ ...b, parent: start.parent }));
    if (start.parent) {
      patch(start.parent, out, (b) => {
        const i = b.children.indexOf(start.key);
        const children = [...b.children];
        children.splice(i, 1, ...start.children);
        return { ...b, children };
      });
    }
  }
  // khối còn lại mà cha đã mất: gắn lên tổ tiên gần nhất còn sống
  for (const b of out.values()) {
    let p = b.parent;
    while (p && !out.has(p)) p = m.get(p)?.parent ?? null;
    if (p !== b.parent) {
      b.parent = p;
      if (p && !out.get(p)!.children.includes(b.key)) out.get(p)!.children.push(b.key);
    }
  }
  rebuildSiblings(out);
  const caret = out.has(r.startKey)
    ? { key: r.startKey, offset: r.startOffset }
    : { key: start.children[0] ?? r.endKey, offset: 0 };
  return { blocks: out, caret };
}

/** Danh sách con theo thứ tự tài liệu, rồi nối anh/em theo danh sách đó. */
function rebuildSiblings(m: BlockMap): void {
  const order = [...m.keys()];
  const pos = new Map(order.map((k, i) => [k, i]));
  for (const b of m.values()) b.children = b.children.filter((c) => m.has(c)).sort((a, c) => pos.get(a)! - pos.get(c)!);
  const groups: string[][] = [order.filter((k) => m.get(k)!.parent === null)];
  for (const b of m.values()) if (b.children.length) groups.push(b.children);
  for (const g of groups) {
    g.forEach((k, i) => {
      const b = m.get(k)!;
      b.prevSibling = g[i - 1] ?? null;
      b.nextSibling = g[i + 1] ?? null;
    });
  }
}

/** Liệt kê con trỏ hỏng: trỏ vào khối không còn, cha và con không khớp, anh/em không đối xứng. */
export function checkTree(m: BlockMap): string[] {
  const issues: string[] = [];
  for (const b of m.values()) {
    if (b.parent && !m.has(b.parent)) issues.push(`${b.key}: cha ${b.parent} không còn`);
    if (b.parent && m.has(b.parent) && !m.get(b.parent)!.children.includes(b.key)) issues.push(`${b.key}: cha ${b.parent} không liệt kê nó`);
    for (const c of b.children) {
      if (!m.has(c)) issues.push(`${b.key}: con ${c} không còn`);
      else if (m.get(c)!.parent !== b.key) issues.push(`${b.key}: con ${c} lại nhận cha khác`);
    }
    if (new Set(b.children).size !== b.children.length) issues.push(`${b.key}: danh sách con bị trùng`);
    for (const [dir, back] of [
      ['nextSibling', 'prevSibling'],
      ['prevSibling', 'nextSibling'],
    ] as const) {
      const k = b[dir];
      if (!k) continue;
      if (!m.has(k)) issues.push(`${b.key}: ${dir === 'nextSibling' ? 'em' : 'anh'} ${k} không còn`);
      else if (m.get(k)![back] !== b.key) issues.push(`${b.key} ↔ ${k}: liên kết anh/em không đối xứng`);
      else if (m.get(k)!.parent !== b.parent) issues.push(`${b.key} ↔ ${k}: anh/em mà khác cha`);
    }
  }
  return issues;
}

// ---------- dựng cây nhanh cho demo và test ----------

export interface Node {
  key: string;
  text?: string;
  children?: Node[];
}

export function buildTree(nodes: Node[]): BlockMap {
  const m: BlockMap = new Map();
  const walk = (list: Node[], parent: string | null) => {
    list.forEach((n, i) => {
      m.set(n.key, {
        key: n.key,
        text: n.text ?? '',
        parent,
        children: (n.children ?? []).map((c) => c.key),
        prevSibling: list[i - 1]?.key ?? null,
        nextSibling: list[i + 1]?.key ?? null,
      });
      walk(n.children ?? [], n.key);
    });
  };
  walk(nodes, null);
  return m;
}

/** In cây theo thứ tự tài liệu, thụt lề theo độ sâu (độ sâu tính theo con trỏ cha). */
export function printTree(m: BlockMap): string[] {
  return [...m.values()].map((b) => {
    let depth = 0;
    let p = b.parent;
    while (p && depth < 10) {
      depth++;
      p = m.get(p)?.parent ?? null;
    }
    return `${'  '.repeat(depth)}${b.key}${b.text ? ` "${b.text}"` : ''}`;
  });
}
