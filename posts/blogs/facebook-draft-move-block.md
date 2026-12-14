---
title: 'Học từ Facebook #289: Kéo một khối trong cây Draft.js: bảy con trỏ phải sửa, chèn "trước" lệch một ô trong danh sách con, và chèn "sau" một khối có con'
description: 'moveBlockInContentState của Draft.js chuyển một khối cùng cả cây con của nó tới trước hoặc sau một khối khác: cắt đoạn liền nhau ra khỏi Map phẳng, chèn lại, rồi sửa danh sách con của cha cũ và cha mới cùng bốn con trỏ anh em. Bài này đọc từng bước, hai chỗ lệch (chèn "trước" dùng vị trí index - 1 nên danh sách con và chuỗi anh em nói hai thứ tự khác nhau, chèn "sau" một khối có con đặt khối mới vào giữa khối đó và con của nó trong thứ tự phẳng), và viết lại kèm hàm kiểm cây.'
date: '2026-12-24T17:50'
series: facebook
seriesOrder: 289
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-draft-move-block.png
tags: ['facebook', 'draft-js', 'tree', 'drag-and-drop', 'immutable']
---

[#262](/blogs/facebook-tree-block-invariants) đã đọc các bất biến của cây khối trong Draft.js: khối lưu trong một Map phẳng theo thứ tự hiển thị, mỗi khối giữ khoá của cha, danh sách con, anh và em, và mọi con trỏ phải có con trỏ ngược khớp với nó. Bài đó kết thúc bằng một phép kiểm thử ngẫu nhiên có một thao tác tên `moveBlock`. Bài này đọc chính thao tác đó trong mã của Draft.js.

`moveBlockInContentState` có trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), và cũng là một file trong kho mã nguồn mở của Draft.js (giấy phép MIT). Nó là phần dữ liệu phía sau thao tác kéo một khối tới chỗ khác: kéo một mục trong danh sách việc lên trên, kéo cả một nhóm có mục con xuống dưới. Hàm dài khoảng trăm dòng, phần lớn là sửa con trỏ. Hai trong số các phép tính vị trí không khớp với phần còn lại.

> [!TIP]
> **Tóm tắt**
> - Đầu vào: nội dung, khối cần chuyển, khối đích, và `'before'` hoặc `'after'` (`'replace'` bị chặn bằng `invariant`).
> - Với cây, khối cần chuyển kéo theo mọi con cháu: một đoạn liền nhau trong Map phẳng, được cắt ra rồi chèn lại ngay trước hoặc ngay sau khối đích.
> - Bảy chỗ được sửa: danh sách con của cha cũ (bỏ khối), anh cũ và em cũ (nối với nhau), anh mới và em mới (trỏ vào khối), danh sách con của cha mới (chèn khối), và chính khối (cha, anh, em mới).
> - Chỗ lệch 1: với `'before'`, vị trí chèn trong danh sách con của cha mới là `index - 1` (hoặc 0), trong khi con trỏ anh em đặt khối ngay trước đích. Danh sách con và chuỗi anh em nói hai thứ tự khác nhau.
> - Chỗ lệch 2: với `'after'`, khối được chèn ngay sau khối đích trong Map phẳng, trước các con của khối đích. Thứ tự phẳng không còn là thứ tự duyệt sâu.
> - Bản viết lại chèn đúng vị trí, chèn sau cả cây con của khối đích, đọc anh em của đích sau khi đã gỡ khối, và có `checkTree` kiểm ba điều: thứ tự phẳng, danh sách con khớp chuỗi anh em, cha khớp con.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/draft-move-block" title="Demo di chuyển block trong cây Draft.js" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/draft-move-block" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/moveBlock.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/moveBlock.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo là danh sách việc hai nhóm, "Mua sắm" (Sữa, Trứng, Bánh mì, Cà phê) và "Việc nhà" (Giặt đồ, Lau nhà). Cột trái là thứ tự hiển thị, cột phải là cây dựng lại từ danh sách con của từng khối. Ở bản sửa, bấm nút nào thì hai cột vẫn khớp và ô "Chỗ lệch trong cây" giữ 0. Bấm "Bật lỗi gốc" rồi "Cà phê lên trước Bánh mì": cột trái đúng (Sữa, Trứng, Cà phê, Bánh mì) nhưng cột phải ra Sữa, Cà phê, Trứng, Bánh mì, và ô đếm báo 1. "Đặt lại" rồi "Giặt đồ xuống sau Mua sắm (nhóm có con)": cột trái hiện Giặt đồ (cấp gốc) chen giữa "Mua sắm" và Sữa, tách nhóm "Mua sắm" khỏi các con của nó; ô đếm báo chỗ thứ tự phẳng khác duyệt sâu. "Lau nhà lên trước Giặt đồ" đúng ở cả hai bản, vì khối đích đứng đầu danh sách con (`index - 1` bị chặn về 0).

## Facebook làm thế nào?

Draft.js là MIT, nên bản dưới đây bám sát mã gốc, chỉ rút gọn và đổi tên biến cho dễ đọc. Phần đầu cắt và chèn trong Map phẳng:

```js
// moveBlockInContentState (rút gọn, tên đặt lại; Draft.js, MIT)
function moveBlockInContentState(content, moved, target, mode) {
  invariant(mode !== 'replace', 'Replacing blocks is not supported.');
  invariant(target.getKey() !== moved.getKey(), 'Block cannot be moved next to itself.');

  const map = content.getBlockMap();
  let movingBlocks = [moved];
  let rest = map.delete(moved.getKey());

  if (moved instanceof ContentBlockNode) {
    movingBlocks = [];
    rest = map.withMutations((m) => {
      // lấy khối và mọi con cháu: đoạn liền nhau từ khối tới trước em kế tiếp
      // (hoặc tới khối phân cách kế tiếp nếu không có em)
      m.toSeq().skipUntil((b) => b.getKey() === moved.getKey())
        .takeWhile(isInSubtree)
        .forEach((b) => { movingBlocks.push(b); m.delete(b.getKey()); });
    });
  }

  const before = rest.toSeq().takeUntil((b) => b === target);
  const after  = rest.toSeq().skipUntil((b) => b === target).skip(1);
  const moving = movingBlocks.map((b) => [b.getKey(), b]);

  let newMap;
  if (mode === 'before') {
    invariant(content.getBlockBefore(target.getKey())?.getKey() !== moved.getKey(), '...');
    newMap = before.concat([...moving, [target.getKey(), target]], after).toOrderedMap();
  } else {
    invariant(content.getBlockAfter(target.getKey())?.getKey() !== moved.getKey(), '...');
    newMap = before.concat([[target.getKey(), target], ...moving], after).toOrderedMap();
  }
  return content.merge({ blockMap: updatePointers(newMap, moved, target, mode, moved instanceof ContentBlockNode), /* selection */ });
}
```

Phần sau sửa con trỏ, chỉ chạy khi nội dung là cây:

```js
function updatePointers(map, moved, target, mode, isTree) {
  if (!isTree) return map;
  const after = mode === 'after';
  const oldParent = moved.getParentKey(), oldPrev = moved.getPrevSiblingKey(), oldNext = moved.getNextSiblingKey();
  const newParent = target.getParentKey();
  const newNext = after ? target.getNextSiblingKey() : target.getKey();
  const newPrev = after ? target.getKey() : target.getPrevSiblingKey();

  return map.withMutations((m) => {
    update(m, oldParent, (b) => b.merge({ children: b.getChildKeys().delete(b.getChildKeys().indexOf(moved.getKey())) }));
    update(m, oldPrev, (b) => b.merge({ nextSibling: oldNext }));
    update(m, oldNext, (b) => b.merge({ prevSibling: oldPrev }));
    update(m, newNext, (b) => b.merge({ prevSibling: moved.getKey() }));
    update(m, newPrev, (b) => b.merge({ nextSibling: moved.getKey() }));
    update(m, newParent, (b) => {
      const kids = b.getChildKeys().toArray();
      const i = kids.indexOf(target.getKey());
      const at = after ? i + 1 : i !== 0 ? i - 1 : 0;
      kids.splice(at, 0, moved.getKey());
      return b.merge({ children: List(kids) });
    });
    update(m, moved.getKey(), (b) => b.merge({ nextSibling: newNext, prevSibling: newPrev, parent: newParent }));
  });
}
```

`update(m, key, fn)` bỏ qua khi `key` rỗng hoặc không có khối. Hai `invariant` chặn trường hợp vô nghĩa: chuyển tới trước khối đang đứng ngay sau nó, hoặc tới sau khối đang đứng ngay trước nó.

## Bên trong: hai cách nói "thứ tự" phải khớp nhau

Một cây khối trong Draft.js nói thứ tự bằng ba cách cùng lúc: thứ tự các khoá trong Map phẳng, danh sách `children` của mỗi khối cha, và chuỗi `prevSibling`/`nextSibling`. Hiển thị đọc Map phẳng. Các thao tác thụt lề, xoá, dán đọc `children` và con trỏ anh em. Ba cách phải luôn nói cùng một thứ tự, đó là bất biến chính của [#262](/blogs/facebook-tree-block-invariants).

**Chèn "trước" lệch một ô.** Lấy danh sách con `[Sữa, Trứng, Bánh mì, Cà phê]`, chuyển Cà phê tới trước Bánh mì:

1. Gỡ Cà phê khỏi cha cũ (cũng là cha mới): `[Sữa, Trứng, Bánh mì]`.
2. Vị trí của đích Bánh mì là 2. `'before'` và 2 khác 0 nên chèn ở `2 - 1 = 1`.
3. Kết quả `[Sữa, Cà phê, Trứng, Bánh mì]`.

Trong khi đó con trỏ anh em đặt Cà phê giữa Trứng và Bánh mì, và Map phẳng cũng vậy. Hiển thị đúng, danh sách con sai. Lần thao tác sau dựa vào `children` (thụt lề Trứng chẳng hạn, cần biết anh của nó) sẽ đọc một thứ tự khác với thứ người dùng nhìn thấy.

Vị trí chèn đúng cho `'before'` là chính `index` của đích: chèn vào đó đẩy đích lùi một ô, khối mới đứng ngay trước nó. `index - 1` chỉ đúng khi đích ở vị trí 0, và khi đó mã đã có nhánh riêng trả 0. Nhánh `!== 0` cho thấy người viết có nghĩ tới trường hợp đầu danh sách; tôi đoán phép trừ đến từ việc nhầm với cách tính vị trí khi khối cũ còn nằm trong danh sách, nhưng lúc này nó đã bị gỡ ở bước trước.

**Chèn "sau" một khối có con.** Chuyển Giặt đồ tới sau "Mua sắm". Map phẳng mới là `before + [Mua sắm, Giặt đồ] + after`, mà `after` bắt đầu bằng Sữa, con đầu của "Mua sắm". Thứ tự phẳng thành `Mua sắm, Giặt đồ, Sữa, Trứng…`. Con trỏ thì nói Giặt đồ là em của "Mua sắm", cùng cấp gốc. Trình hiển thị duyệt Map phẳng sẽ vẽ Giặt đồ ngay dưới "Mua sắm", trước các con của nó. Thứ tự đúng phải là sau cả cây con: `Mua sắm, Sữa, Trứng, Bánh mì, Cà phê, Giặt đồ`.

Có thể trình soạn thảo dùng hàm này chỉ cho phép thả "sau" vào những khối lá, khi đó trường hợp này không xảy ra từ giao diện. Nhưng hàm không kiểm điều kiện đó, và `invariant` duy nhất của nhánh `'after'` chỉ xét khối liền sau trong Map phẳng.

**Đọc anh em của đích trước khi gỡ.** Bản gốc lấy `target.getPrevSiblingKey()` từ đối tượng đích ban đầu, trước mọi thay đổi. Nếu khối cần chuyển chính là anh của đích, giá trị đó trỏ vào khối cần chuyển. Hai `invariant` chặn trường hợp liền kề trong Map phẳng, mà với khối không có con thì liền kề phẳng và liền kề anh em là một, nên trên thực tế không lọt. Bản viết lại vẫn đọc sau khi gỡ, để không phải dựa vào lập luận đó.

## Viết lại

::: spoiler `src/lib/moveBlock.ts`: chuyển khối trong cây phẳng, sửa bảy con trỏ, kèm hàm kiểm
```ts /**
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
```
:::

## Đi qua code

**Cây là một mảng khối thường.** Bản viết lại không dùng Immutable.js; `moveBlock` sao chép nông từng khối (kèm mảng `children`) vào một `Map`, sửa trên bản sao, rồi trả mảng mới theo thứ tự phẳng mới. Cây cũ không đổi, nên undo chỉ cần giữ tham chiếu cũ.

**Cắt bằng `subtreeKeys`.** Duyệt sâu từ khối cần chuyển theo `children`, thay cho cách bản gốc dò điểm kết thúc của đoạn liền nhau bằng em kế tiếp hoặc khối phân cách. Hai cách cho cùng kết quả khi cây đúng; duyệt theo `children` dễ đọc hơn và không phụ thuộc thứ tự phẳng đang đúng hay sai.

**Chặn chuyển vào chính cây con của mình.** Kéo "Mua sắm" vào giữa các con của nó là một vòng lặp; bản gốc không kiểm, bản viết lại ném lỗi.

**Chèn "sau" cây con của đích.** Vị trí trong thứ tự phẳng là vị trí của đích cộng số khối trong cây con của đích. `legacy: true` dùng 1, như bản gốc.

**Vị trí trong danh sách con là `index` cho `'before'`, `index + 1` cho `'after'`**, tính sau khi đã gỡ khối khỏi cha cũ. Nhờ gỡ trước, kéo trong cùng một cha không cần xử lý riêng.

**Cùng bảy chỗ sửa như bản gốc**: cha cũ, anh cũ, em cũ, anh mới, em mới, cha mới, chính khối. Khác biệt là anh và em mới của đích được đọc sau khi gỡ.

**`checkTree`** đi từ khối gốc đầu tiên theo chuỗi anh em, xuống con theo `children`, và kiểm ba điều: cha của mỗi khối khớp nơi nó được tìm thấy, `prevSibling` khớp khối đứng trước, `children` khớp chuỗi anh em của con, và cuối cùng thứ tự phẳng khớp thứ tự duyệt sâu. [#262](/blogs/facebook-tree-block-invariants) có bản kiểm đầy đủ hơn (cây nối liền, không có khối mồ côi); bản ở đây đủ cho demo.

## Tại sao không làm cách khác?

**Sao không bỏ hẳn con trỏ anh em, chỉ giữ `children`?** Draft.js giữ cả hai để các thao tác cục bộ (tìm anh, tìm em) không phải tìm vị trí trong mảng của cha. Đổi lại, mỗi thao tác phải sửa nhiều chỗ, và chính bài này cho thấy cái giá đó. Một cấu trúc mới có thể chọn chỉ giữ `children` và tính anh em khi cần.

**Sao không xây lại cả cây sau mỗi lần chuyển?** Với tài liệu nhỏ, dựng lại Map phẳng và con trỏ từ `children` là cách chắc chắn nhất. Với tài liệu lớn và Immutable.js, sửa cục bộ giữ được chia sẻ cấu trúc cho các khối không đổi. Bản viết lại vẫn sửa cục bộ, và dùng `checkTree` trong test để bắt sai lệch.

**Sao không kiểm cây ngay trong hàm?** `checkTree` duyệt toàn bộ cây, đắt với tài liệu dài. Chạy nó trong test và chế độ phát triển là đủ.

## Edge case và cạm bẫy

- **Chuyển ra cấp gốc.** Khi đích ở cấp gốc, cha mới là `null`; không có danh sách con nào để chèn, chỉ có con trỏ anh em.
- **Chuyển vào một cha khác.** "Đưa Sữa lên trước Lau nhà" đổi cha từ "Mua sắm" sang "Việc nhà"; cả hai danh sách con được sửa.
- **Nội dung không phải cây.** Bản gốc bỏ qua mọi bước sửa con trỏ khi khối không phải `ContentBlockNode`; khi đó chỉ có Map phẳng cần đổi.
- **Vùng chọn.** Bản gốc đặt `selectionBefore` bằng vùng chọn cũ và `selectionAfter` về khối vừa chuyển, để undo đưa con trỏ về đúng chỗ. Bản viết lại không quản lý vùng chọn.
- **Khoá trùng.** Hàm giả định khoá duy nhất; dán nội dung từ chỗ khác vào phải đổi khoá trước ([#207](/blogs/facebook-draft-rekey-block-tree)).

## Dùng trong dự án

```ts
const tree = buildTree([['Mua sắm', 0], ['Sữa', 1], ['Trứng', 1], ['Việc nhà', 0], ['Giặt đồ', 1]]);

const next = moveBlock(tree, 'Trứng', 'Sữa', 'before');
if (import.meta.env.DEV) {
  const issues = checkTree(next);
  if (issues.length) console.error('Cây lệch sau khi chuyển', issues);
}
setTree(next);
```

Với kéo thả, phần giao diện chỉ cần quyết định khối đích và `'before'`/`'after'` từ vị trí con trỏ so với nửa trên hoặc nửa dưới của khối; phần dữ liệu là `moveBlock`.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { buildTree, checkTree, moveBlock, subtreeKeys } from './moveBlock';

const tree = () =>
  buildTree([
    ['A', 0],
    ['A1', 1],
    ['A2', 1],
    ['A3', 1],
    ['A4', 1],
    ['B', 0],
    ['B1', 1],
  ]);

const childrenOf = (t: ReturnType<typeof tree>, k: string) => t.find((b) => b.key === k)!.children;

describe('moveBlock', () => {
  it('chèn trước trong cùng cha: danh sách con khớp chuỗi anh em', () => {
    const t = moveBlock(tree(), 'A4', 'A3', 'before');
    expect(childrenOf(t, 'A')).toEqual(['A1', 'A2', 'A4', 'A3']);
    expect(checkTree(t)).toEqual([]);
  });

  it('bản gốc chèn trước lệch một ô', () => {
    const t = moveBlock(tree(), 'A4', 'A3', 'before', { legacy: true });
    expect(childrenOf(t, 'A')).toEqual(['A1', 'A4', 'A2', 'A3']);
    expect(checkTree(t)).toHaveLength(1);
  });

  it('chèn sau một khối có con: sau cả cây con', () => {
    const t = moveBlock(tree(), 'B1', 'A', 'after');
    expect(t.map((b) => b.key)).toEqual(['A', 'A1', 'A2', 'A3', 'A4', 'B1', 'B']);
    expect(checkTree(t)).toEqual([]);
    const old = moveBlock(tree(), 'B1', 'A', 'after', { legacy: true });
    expect(old.map((b) => b.key).slice(0, 2)).toEqual(['A', 'B1']);
    expect(checkTree(old).some((i) => i.key === '*')).toBe(true);
  });

  it('chuyển cả cây con và đổi cha', () => {
    const t = moveBlock(tree(), 'A', 'B1', 'before');
    expect(t.map((b) => b.key)).toEqual(['B', 'A', 'A1', 'A2', 'A3', 'A4', 'B1']);
    expect(childrenOf(t, 'B')).toEqual(['A', 'B1']);
    expect(checkTree(t)).toEqual([]);
  });

  it('không sửa cây cũ', () => {
    const t0 = tree();
    moveBlock(t0, 'A4', 'A1', 'before');
    expect(childrenOf(t0, 'A')).toEqual(['A1', 'A2', 'A3', 'A4']);
    expect(subtreeKeys(t0, 'A')).toHaveLength(5);
  });

  it('chặn chuyển tới chính nó và vào cây con của nó', () => {
    expect(() => moveBlock(tree(), 'A', 'A', 'after')).toThrow();
    expect(() => moveBlock(tree(), 'A', 'A2', 'before')).toThrow();
  });
});
```
:::

## So với thư viện và chuẩn web

- **Draft.js** (MIT) là nguồn của hàm này; kho mã của nó có file `moveBlockInContentState.js` và đã chuyển sang chế độ lưu trữ.
- **Lexical** (MIT, cũng của Meta) lưu cây bằng con trỏ `__parent`, `__first`, `__last`, `__prev`, `__next` và có `insertBefore`, `insertAfter` trên node; các phép đó gỡ node khỏi chỗ cũ trước khi chèn.
- **ProseMirror** biểu diễn tài liệu là cây bất biến, chuyển khối bằng một `ReplaceStep` hoặc các bước liên tiếp, không có con trỏ anh em phải sửa tay.
- **dnd-kit `arrayMove`** và **SortableJS** xử lý đổi chỗ trong một mảng phẳng; cây cần thêm bước như ở đây.
- Trong series: [#262 kiểm tra cây khối lưu phẳng](/blogs/facebook-tree-block-invariants), [#225 xoá một vùng trong cây khối](/blogs/facebook-draft-tree-remove-range), [#207 đổi khoá khi dán cây khối](/blogs/facebook-draft-rekey-block-tree), [kéo thả không nháy](/blogs/facebook-flicker-free-drag-drop).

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
- **#289 Di chuyển khối trong cây Draft.js** (bài này)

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




