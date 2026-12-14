/**
 * Di chuyển một block (kèm cả cây con của nó) lên trước hoặc xuống sau một block khác trong một cây block kiểu
 * Draft.js: các block nằm trong một danh sách phẳng theo thứ tự duyệt sâu, mỗi block còn giữ `parent`, `children`,
 * `prevSibling`, `nextSibling`.
 *
 * - Cắt block và toàn bộ con cháu (một đoạn liền nhau trong danh sách phẳng) ra, rồi chèn lại.
 * - `'before'`: chèn ngay trước block đích. `'after'`: chèn sau block đích **và cả cây con của nó**, để thứ tự phẳng
 *   vẫn là thứ tự duyệt sâu.
 * - Sửa bảy chỗ: danh sách `children` của cha cũ và cha mới, hai anh em cũ nối lại với nhau, hai anh em mới trỏ vào
 *   block, và `parent` cùng hai con trỏ anh em của chính block.
 * - Vị trí trong `children` của cha mới tính sau khi đã gỡ block khỏi cha cũ, nên kéo trong cùng một cha cũng đúng.
 * - `checkTree` kiểm cây: thứ tự phẳng khớp duyệt sâu, `children` khớp chuỗi anh em, `parent` khớp `children`.
 *
 * `legacy: true` tái hiện bản gốc: với `'before'`, vị trí trong `children` là `index - 1` (lệch một ô so với
 * con trỏ anh em), và với `'after'` block được chèn ngay sau block đích, trước cây con của nó.
 *
 * Viết lại theo moveBlockInContentState của Draft.js (giấy phép MIT, Meta Platforms, Inc.).
 */

export interface TreeBlock {
  key: string;
  text: string;
  parent: string | null;
  children: string[];
  prevSibling: string | null;
  nextSibling: string | null;
}

/** danh sách phẳng, theo thứ tự hiển thị */
export type BlockTree = TreeBlock[];

export type InsertionMode = 'before' | 'after';

/** block và mọi con cháu, đúng thứ tự trong danh sách phẳng */
export function subtreeKeys(tree: BlockTree, key: string): string[] {
  const byKey = new Map(tree.map((b) => [b.key, b]));
  const out: string[] = [];
  const walk = (k: string) => {
    out.push(k);
    for (const c of byKey.get(k)!.children) walk(c);
  };
  walk(key);
  return out;
}

export function moveBlock(
  tree: BlockTree,
  movedKey: string,
  targetKey: string,
  mode: InsertionMode,
  opts: { legacy?: boolean } = {},
): BlockTree {
  if (movedKey === targetKey) throw new Error('Không thể di chuyển block tới chính nó');
  const moving = subtreeKeys(tree, movedKey);
  if (moving.includes(targetKey)) throw new Error('Không thể đưa block vào trong cây con của chính nó');

  // bản sao nông từng block để không sửa cây cũ
  const map = new Map(tree.map((b) => [b.key, { ...b, children: [...b.children] }]));
  const moved = map.get(movedKey)!;
  const target = map.get(targetKey)!;

  // 1. thứ tự phẳng
  const movingSet = new Set(moving);
  const rest = tree.filter((b) => !movingSet.has(b.key)).map((b) => b.key);
  let at = rest.indexOf(targetKey);
  if (mode === 'after') {
    const targetSpan = opts.legacy ? 1 : subtreeKeys(tree, targetKey).length;
    at += targetSpan;
  }
  const order = [...rest.slice(0, at), ...moving, ...rest.slice(at)];

  // 2. gỡ khỏi chỗ cũ
  const oldPrev = moved.prevSibling;
  const oldNext = moved.nextSibling;
  if (moved.parent) {
    const p = map.get(moved.parent)!;
    p.children = p.children.filter((k) => k !== movedKey);
  }
  if (oldPrev) map.get(oldPrev)!.nextSibling = oldNext;
  if (oldNext) map.get(oldNext)!.prevSibling = oldPrev;

  // 3. gắn vào chỗ mới (đọc anh em của đích sau khi đã gỡ, vì đích có thể vừa là anh em liền kề)
  const newPrev = mode === 'after' ? targetKey : target.prevSibling;
  const newNext = mode === 'after' ? target.nextSibling : targetKey;
  if (newPrev) map.get(newPrev)!.nextSibling = movedKey;
  if (newNext) map.get(newNext)!.prevSibling = movedKey;
  if (target.parent) {
    const p = map.get(target.parent)!;
    const ti = p.children.indexOf(targetKey);
    const insertAt = mode === 'after' ? ti + 1 : opts.legacy ? (ti !== 0 ? ti - 1 : 0) : ti;
    p.children.splice(insertAt, 0, movedKey);
  }
  moved.parent = target.parent;
  moved.prevSibling = newPrev;
  moved.nextSibling = newNext;

  return order.map((k) => map.get(k)!);
}

export interface TreeIssue {
  key: string;
  problem: string;
}

export function checkTree(tree: BlockTree): TreeIssue[] {
  const issues: TreeIssue[] = [];
  const byKey = new Map(tree.map((b) => [b.key, b]));
  // gốc: block không có cha, theo chuỗi anh em
  const roots = tree.filter((b) => b.parent === null);
  const first = roots.find((b) => b.prevSibling === null);
  const dfs: string[] = [];
  const seen = new Set<string>();
  const walkSiblings = (start: TreeBlock | undefined, parent: string | null) => {
    let cur = start;
    let prev: string | null = null;
    while (cur && !seen.has(cur.key)) {
      seen.add(cur.key);
      if (cur.parent !== parent) issues.push({ key: cur.key, problem: `parent là ${cur.parent}, cần ${parent}` });
      if (cur.prevSibling !== prev) issues.push({ key: cur.key, problem: `prevSibling là ${cur.prevSibling}, cần ${prev}` });
      dfs.push(cur.key);
      const kids = cur.children.map((k) => byKey.get(k)!);
      const firstKid = kids.find((k) => k && k.prevSibling === null);
      // children phải khớp chuỗi anh em
      const chain: string[] = [];
      for (let k = firstKid; k && chain.length <= kids.length; k = k.nextSibling ? byKey.get(k.nextSibling) : undefined) chain.push(k.key);
      if (chain.join() !== cur.children.join())
        issues.push({ key: cur.key, problem: `children [${cur.children}] khác chuỗi anh em [${chain}]` });
      walkSiblings(firstKid, cur.key);
      prev = cur.key;
      cur = cur.nextSibling ? byKey.get(cur.nextSibling) : undefined;
    }
  };
  walkSiblings(first, null);
  const flat = tree.map((b) => b.key);
  if (dfs.join() !== flat.join()) issues.push({ key: '*', problem: `thứ tự phẳng [${flat}] khác duyệt sâu [${dfs}]` });
  return issues;
}

/** dựng cây từ dạng thụt lề: mỗi phần tử là [key, độ sâu] */
export function buildTree(rows: [string, number][]): BlockTree {
  const blocks: TreeBlock[] = [];
  const stack: TreeBlock[] = [];
  const lastChild = new Map<string | null, TreeBlock>();
  for (const [key, depth] of rows) {
    while (stack.length > depth) stack.pop();
    const parent = stack.length ? stack[stack.length - 1].key : null;
    const prev = lastChild.get(parent) ?? null;
    const b: TreeBlock = { key, text: key, parent, children: [], prevSibling: prev ? prev.key : null, nextSibling: null };
    if (prev) prev.nextSibling = key;
    if (parent) stack[stack.length - 1].children.push(key);
    lastChild.set(parent, b);
    lastChild.delete(key);
    blocks.push(b);
    stack.push(b);
  }
  return blocks;
}
