---
title: 'Học từ Facebook #207: Dán lại một đoạn cây block trong Draft.js, đổi khoá mà không làm đứt liên kết cha, con, anh em'
description: 'Copy một đoạn trong trình soạn thảo rồi dán lại ngay bên dưới: các block được dán phải có khoá mới, nếu không sẽ trùng với block gốc. Danh sách phẳng thì chỉ cần đổi khoá. Cây block (mỗi block nhớ cha, các con, anh trước, em sau bằng khoá) thì phải sửa mọi chỗ đang trỏ tới khoá cũ, cắt liên kết trỏ ra ngoài đoạn và nối các block mất cha thành chuỗi gốc. Bài này đọc randomizeBlockMapKeys và generateRandomKey của Draft.js, chỉ ra một cái bẫy khi sửa tại chỗ, và viết lại.'
date: '2026-12-15T10:10'
series: facebook
seriesOrder: 207
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-draft-rekey-block-tree.png
tags: ['facebook', 'draft-js', 'editor', 'tree', 'javascript']
---

Trong Draft.js, tài liệu là một `OrderedMap` từ khoá sang block. Khoá là chuỗi ngắn như `"4b2kf"`, dùng làm `key` khi React vẽ, dùng để tra block khi người dùng gõ, và dùng trong vùng chọn (`anchorKey`, `focusKey`). Hai block cùng khoá trong một tài liệu là lỗi: React vẽ nhầm, vùng chọn trỏ nhầm.

Khi người dùng copy một đoạn rồi dán, đoạn được dán chính là các block vừa copy, cùng khoá. Draft.js giải quyết bằng `getContentStateFragment`: cắt đoạn được chọn ra, rồi gọi `randomizeBlockMapKeys` để đổi toàn bộ khoá. Mã nguồn có trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase) và cũng là một phần của Draft.js (giấy phép MIT).

Với tài liệu phẳng, đổi khoá là việc một dòng. Draft.js còn có chế độ cây (thử nghiệm, bật bằng cờ), nơi mỗi block là `ContentBlockNode` với bốn liên kết: `parent`, `children`, `prevSibling`, `nextSibling`, tất cả là khoá. Đổi khoá của một block thì mọi liên kết đang trỏ tới nó phải đổi theo. Đoạn được copy lại thường bị cắt giữa cây, nên có liên kết trỏ ra ngoài.

> [!TIP]
> **Tóm tắt**
> - Phẳng: mỗi block một khoá mới, giữ thứ tự.
> - Cây: với mỗi block, sinh khoá mới `k`, rồi: em sau có trong đoạn thì đặt anh của nó là `k`, không có thì cắt; tương tự với anh trước; cha có trong đoạn thì thay khoá cũ bằng `k` trong danh sách con của cha; không có cha thì block thành gốc và được nối vào sau gốc trước đó; mỗi con có trong đoạn thì đặt cha là `k`, không có thì bỏ khỏi danh sách con.
> - Khoá mới: số ngẫu nhiên 24 bit viết ở cơ số 32, sinh lại nếu đã cấp hoặc nếu trông giống số.
> - Cái bẫy: nếu đọc liên kết từ bản đang sửa, block sau sẽ thấy liên kết đã bị block trước đổi sang khoá mới, tra khoá mới không thấy, và cắt nhầm. Bản viết lại đọc liên kết từ bản chưa sửa.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/rekey-tree" title="Demo rekey-tree" loading="lazy" style="height: 760px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/rekey-tree" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/rekeyTree.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/rekeyTree.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Mặc định đoạn copy là từ `t1b` ("Mua vé xe") tới `t2a` ("Áo ấm"). Đoạn này cắt mất cha của `t1b` và có một gốc `t2` ở giữa. Bản dán bên phải có khoá mới, `t1b` thành gốc và được nối với `t2`, liên kết anh của `t1b` (trỏ tới `t1a` ở ngoài) bị cắt; dòng dưới cùng báo mọi liên kết khớp hai chiều. Bật "Chỉ đổi khoá" để thấy cách làm cho danh sách phẳng để lại toàn liên kết trỏ vào khoá cũ. Bật "Cách sai" để thấy cây bị dẹt: mọi block mất cha.

## Facebook làm thế nào?

### Khi nào cần đổi khoá

```js
// getContentStateFragment (Draft.js, rút gọn)
function getContentStateFragment(contentState, selection) {
  const startKey = selection.getStartKey(), startOffset = selection.getStartOffset();
  const endKey = selection.getEndKey(), endOffset = selection.getEndOffset();
  const content = removeEntitiesAtEdges(contentState, selection);
  const blockMap = content.getBlockMap();
  const keys = blockMap.keySeq();
  const from = keys.indexOf(startKey), to = keys.indexOf(endKey) + 1;
  return randomizeBlockMapKeys(
    blockMap.slice(from, to).map((block, key) => {
      // block đầu và block cuối bị cắt theo offset của vùng chọn
      ...
    }),
  );
}
```

`slice(from, to)` cắt theo thứ tự trong map, không theo cây. Với cây, thứ tự trong map là thứ tự duyệt trước (cha rồi tới các con), nên một đoạn liên tiếp có thể bắt đầu ở giữa một nhánh và kết thúc ở nhánh khác.

### Đổi khoá

```js
// randomizeBlockMapKeys (Draft.js, rút gọn)
const randomizeFlat = (blockMap) =>
  OrderedMap(blockMap.toArray().map((block) => {
    const key = generateRandomKey();
    return [key, block.set('key', key)];
  }));

const randomizeTree = (blockMap) => {
  const newKeyOf = {};
  let lastRoot;
  return OrderedMap(
    blockMap.withMutations((map) => {
      map.forEach((block) => {
        const oldKey = block.getKey(), next = block.getNextSiblingKey(), prev = block.getPrevSiblingKey();
        const children = block.getChildKeys(), parent = block.getParentKey();
        const key = generateRandomKey();
        newKeyOf[oldKey] = key;

        if (next) map.get(next) ? map.setIn([next, 'prevSibling'], key) : map.setIn([oldKey, 'nextSibling'], null);
        if (prev) map.get(prev) ? map.setIn([prev, 'nextSibling'], key) : map.setIn([oldKey, 'prevSibling'], null);

        if (parent && map.get(parent)) {
          const siblings = map.get(parent).getChildKeys();
          map.setIn([parent, 'children'], siblings.set(siblings.indexOf(block.getKey()), key));
        } else {
          map.setIn([oldKey, 'parent'], null);
          if (lastRoot) {
            map.setIn([lastRoot.getKey(), 'nextSibling'], key);
            map.setIn([oldKey, 'prevSibling'], newKeyOf[lastRoot.getKey()]);
          }
          lastRoot = map.get(oldKey);
        }

        children.forEach((child) => {
          map.get(child)
            ? map.setIn([child, 'parent'], key)
            : map.setIn([oldKey, 'children'], block.getChildKeys().filter((c) => c !== child));
        });
      });
    }).toArray().map((block) => [newKeyOf[block.getKey()], block.set('key', newKeyOf[block.getKey()])]),
  );
};

const randomizeBlockMapKeys = (blockMap) =>
  blockMap.first() instanceof ContentBlockNode ? randomizeTree(blockMap) : randomizeFlat(blockMap);
```

Chế độ được đoán từ block đầu tiên: là `ContentBlockNode` thì coi cả map là cây.

### Sinh khoá

```js
// generateRandomKey (Draft.js)
const seenKeys = {};
const MULTIPLIER = Math.pow(2, 24);

function generateRandomKey() {
  let key;
  while (key === undefined || seenKeys.hasOwnProperty(key) || !isNaN(+key)) {
    key = Math.floor(Math.random() * MULTIPLIER).toString(32);
  }
  seenKeys[key] = true;
  return key;
}
```

## Bên trong: ba quyết định nhỏ

**Sửa từ cả hai đầu của mỗi liên kết.** Mỗi liên kết trong cây có hai đầu: `A.nextSibling = B` đi cùng `B.prevSibling = A`; `C.parent = P` đi cùng `P.children` chứa `C`. Khi tới block `X`, thuật toán không sửa liên kết của chính `X` (trừ khi cắt), mà sửa đầu bên kia: báo cho em sau "anh của bạn giờ là `k`", báo cho cha "con của bạn giờ là `k`", báo cho các con "cha của bạn giờ là `k`". Liên kết của chính `X` sẽ được sửa khi block ở đầu kia được duyệt. Duyệt hết map thì mọi liên kết đã được sửa từ phía bên kia.

**Gốc mồ côi được nối thành chuỗi.** Đoạn copy từ giữa cây có thể chứa các block có cha nằm ngoài đoạn. Chúng thành gốc (`parent = null`). Nếu để nguyên, các gốc này không có liên kết anh em với nhau, và khi dán vào, code duyệt cây theo `nextSibling` sẽ chỉ thấy gốc đầu tiên. `lastRoot` nối chúng lại theo thứ tự.

**Khoá không được trông giống số.** `!isNaN(+key)` loại các khoá như `"123"` hay `"1e5"`. Trong một object JavaScript, khoá dạng số nguyên luôn được xếp lên đầu theo thứ tự tăng, bất kể thứ tự chèn. Chỗ nào khoá block bị dùng làm tên thuộc tính của một object thường (một bảng tra, dữ liệu đã tuần tự hoá) thì một khoá như `"123"` sẽ làm thứ tự sai; tôi đoán đây là lý do của điều kiện này, mã nguồn không ghi chú. Khoá dạng số không hiếm: tôi đếm thử trên một mẫu đều của không gian 2²⁴, khoảng 0,7% khoá 5 ký tự trông giống số, gồm khoá toàn chữ số và khoá dạng `12e34` mà JavaScript đọc thành số mũ.

## Viết lại

::: spoiler `src/lib/rekeyTree.ts`: đổi khoá danh sách phẳng và cây block

```ts /**
 * Viết lại ý tưởng của `randomizeBlockMapKeys` + `generateRandomKey` (Draft.js, MIT): khi copy một
 * đoạn văn bản trong editor rồi dán lại, các block được dán phải có khoá mới, nếu không sẽ trùng với
 * block gốc vẫn còn trong tài liệu. Với danh sách phẳng thì chỉ cần đổi khoá từng block. Với cây block
 * (mỗi block nhớ cha, các con, anh trước, em sau bằng khoá) thì đổi khoá một block phải sửa luôn mọi
 * chỗ đang trỏ tới nó, và đoạn được copy thường bị cắt giữa cây nên có liên kết trỏ ra ngoài:
 * - liên kết anh/em trỏ ra ngoài đoạn → đặt null;
 * - cha nằm ngoài đoạn → block thành gốc, và các gốc như vậy được nối thành một chuỗi anh em theo thứ tự;
 * - con nằm ngoài đoạn → bỏ khỏi danh sách con.
 * Khoá mới: số ngẫu nhiên 24 bit viết ở cơ số 32, bỏ khoá đã cấp và khoá trông giống số (khoá kiểu
 * "123" bị object JavaScript tự xếp lên đầu, làm sai thứ tự block).
 * Khác bản gốc: dùng Map và object thường thay cho Immutable.js; liên kết được đọc từ bản chưa sửa
 * (bản gốc gọi forEach ngay trên map đang sửa); tập khoá đã cấp nằm trong một bộ sinh khoá (bản gốc
 * dùng một tập toàn cục không bao giờ xoá).
 */

export interface TreeBlock {
  key: string;
  text: string;
  parent: string | null;
  children: string[];
  prevSibling: string | null;
  nextSibling: string | null;
}

export interface FlatBlock {
  key: string;
  text: string;
}

export type KeyGen = () => string;

export function createKeyGen(random: () => number = Math.random): KeyGen {
  const seen = new Set<string>();
  const SPACE = 2 ** 24;
  return () => {
    let k: string | undefined;
    while (k === undefined || seen.has(k) || !Number.isNaN(Number(k))) {
      k = Math.floor(random() * SPACE).toString(32);
    }
    seen.add(k);
    return k;
  };
}

/** danh sách phẳng: chỉ đổi khoá, giữ thứ tự */
export function rekeyFlat<B extends FlatBlock>(blocks: Map<string, B>, gen: KeyGen): Map<string, B> {
  const out = new Map<string, B>();
  for (const b of blocks.values()) {
    const k = gen();
    out.set(k, { ...b, key: k });
  }
  return out;
}

/** cây block: đổi khoá và sửa mọi liên kết, cắt liên kết trỏ ra ngoài đoạn */
export function rekeyTree(blocks: Map<string, TreeBlock>, gen: KeyGen, opts: { readWorking?: boolean } = {}): Map<string, TreeBlock> {
  // Ghi vào bản sao, nhưng ĐỌC liên kết từ bản gốc chưa sửa: khi tới block B, bản sao của B có thể
  // đã bị block A trước đó đổi liên kết sang khoá mới của A, tra khoá mới đó sẽ không thấy và cắt nhầm.
  const work = new Map<string, TreeBlock>();
  for (const [k, b] of blocks) work.set(k, { ...b, children: [...b.children] });
  const newKey = new Map<string, string>();
  let lastRoot: string | null = null;

  for (const [oldKey, snapshot] of blocks) {
    const block = work.get(oldKey)!;
    // readWorking chỉ để minh hoạ cách sai trong demo: đọc liên kết từ bản đang sửa
    const orig = opts.readWorking ? block : snapshot;
    const k = gen();
    newKey.set(oldKey, k);

    if (orig.nextSibling) {
      const next = work.get(orig.nextSibling);
      if (next) next.prevSibling = k;
      else block.nextSibling = null;
    }
    if (orig.prevSibling) {
      const prev = work.get(orig.prevSibling);
      if (prev) prev.nextSibling = k;
      else block.prevSibling = null;
    }

    const parent = orig.parent ? work.get(orig.parent) : undefined;
    if (parent) {
      const i = parent.children.indexOf(oldKey);
      if (i >= 0) parent.children[i] = k;
    } else {
      block.parent = null;
      if (lastRoot !== null) {
        work.get(lastRoot)!.nextSibling = k;
        block.prevSibling = newKey.get(lastRoot)!;
      }
      lastRoot = oldKey;
    }

    for (const childKey of orig.children) {
      const child = work.get(childKey);
      if (child) child.parent = k;
      else block.children = block.children.filter((c) => c !== childKey);
    }
  }

  const out = new Map<string, TreeBlock>();
  for (const [oldKey, b] of work) {
    const k = newKey.get(oldKey)!;
    out.set(k, { ...b, key: k });
  }
  return out;
}

/** kiểm tra mọi liên kết trong cây trỏ tới block có thật và hai chiều khớp nhau */
export function checkLinks(blocks: Map<string, TreeBlock>): string[] {
  const errs: string[] = [];
  for (const b of blocks.values()) {
    if (b.parent !== null) {
      const p = blocks.get(b.parent);
      if (!p) errs.push(`${b.key}: cha ${b.parent} không có`);
      else if (!p.children.includes(b.key)) errs.push(`${b.key}: cha ${b.parent} không nhận con`);
    }
    for (const c of b.children) {
      const ch = blocks.get(c);
      if (!ch) errs.push(`${b.key}: con ${c} không có`);
      else if (ch.parent !== b.key) errs.push(`${b.key}: con ${c} trỏ cha khác`);
    }
    if (b.nextSibling !== null) {
      const n = blocks.get(b.nextSibling);
      if (!n) errs.push(`${b.key}: em ${b.nextSibling} không có`);
      else if (n.prevSibling !== b.key) errs.push(`${b.key}: em ${b.nextSibling} không trỏ ngược`);
    }
    if (b.prevSibling !== null && !blocks.get(b.prevSibling)) errs.push(`${b.key}: anh ${b.prevSibling} không có`);
  }
  return errs;
}

/** cắt một đoạn liên tiếp theo thứ tự từ khoá đầu tới khoá cuối (giống lúc copy) */
export function sliceBlocks<B extends { key: string }>(blocks: Map<string, B>, fromKey: string, toKey: string): Map<string, B> {
  const keys = [...blocks.keys()];
  const a = keys.indexOf(fromKey);
  const b = keys.indexOf(toKey);
  const out = new Map<string, B>();
  if (a < 0 || b < a) return out;
  for (const k of keys.slice(a, b + 1)) out.set(k, blocks.get(k)!);
  return out;
}
```

:::

## Đi qua code

- **`createKeyGen(random)`** là `generateRandomKey` có tập khoá đã cấp riêng và nhận hàm ngẫu nhiên từ ngoài. `Number.isNaN(Number(k))` tương đương `isNaN(+k)`.
- **`rekeyFlat`** giữ nguyên block, chỉ đổi khoá, giữ thứ tự.
- **`rekeyTree`** làm bản sao nông của mọi block (danh sách con được sao riêng), rồi duyệt theo thứ tự. Phần ghi đi vào bản sao (`work`), phần đọc liên kết lấy từ bản chưa sửa (`snapshot`). Đó là khác biệt chính so với bản gốc, giải thích ở phần dưới.
- **Duyệt các con.** Bản gốc gọi `filter` trên `block.getChildKeys()` của block lúc bắt đầu, nên nếu một block có hai con nằm ngoài đoạn, lần lọc thứ hai sẽ tính lại từ danh sách ban đầu và để lại con thứ nhất. Bản viết lại lọc trên danh sách đang có (`block.children`), nên cả hai đều bị bỏ.
- **`checkLinks`** không có trong bản gốc. Nó kiểm tra mọi liên kết trỏ tới block có thật và hai chiều khớp nhau; demo và test dùng nó.
- **`readWorking`** chỉ để demo cách sai.

## Tại sao không làm cách khác?

**Đổi khoá trong hai lượt: lượt đầu sinh bảng khoá cũ sang khoá mới, lượt sau thay mọi liên kết theo bảng.** Cách này dễ hiểu hơn và không có cái bẫy đọc ghi lẫn nhau: lượt hai chỉ cần `newKey.get(oldKey) ?? null` cho mỗi liên kết. Phần nối các gốc mồ côi vẫn phải làm riêng. Bản của Draft.js làm trong một lượt, sửa từ đầu bên kia; tôi không thấy lý do hiệu năng đáng kể cho lựa chọn đó với vài trăm block.

**Không lưu liên kết, tính từ thứ tự và độ sâu.** Nhiều trình soạn thảo cây (ProseMirror, Lexical) lưu cây bằng con trỏ hoặc mảng con thật, không bằng khoá, nên khi copy chỉ cần sao cấu trúc và sinh id mới cho node. Draft.js giữ `OrderedMap` phẳng vì toàn bộ thư viện dựa trên nó, và thêm liên kết bằng khoá để có cây mà không phải viết lại.

**Khoá theo bộ đếm tăng dần.** Không cần ngẫu nhiên, không cần tập khoá đã cấp. Nhưng khoá phải duy nhất cả khi dán nội dung từ tài liệu khác hay từ phiên khác (nội dung dạng thô đã lưu); bộ đếm bắt đầu lại từ 0 mỗi lần tải trang sẽ trùng với khoá đã lưu.

## Edge case và cạm bẫy

- **Đọc liên kết từ bản đang sửa.** Giả sử `A` có hai con `A1`, `A2`. Duyệt `A`: đặt `A1.parent = kA`, `A2.parent = kA`. Duyệt `A1`: nếu đọc `A1.parent` từ bản đang sửa thì được `kA`, tra `kA` trong map (map vẫn theo khoá cũ) không thấy, nên `A1` bị coi là mồ côi: `parent = null`, thành gốc. Tương tự với anh em. Kết quả là cây bị dẹt thành một chuỗi gốc, và danh sách con của `A` trỏ tới khoá không có. Demo bật được cách sai này. Bản gốc gọi `forEach` ngay trên map đang được sửa trong `withMutations`; tôi không chạy được Immutable.js ở đây để xác nhận nó đọc giá trị cũ hay giá trị vừa sửa, nên chỉ ghi lại đây là chỗ cần cẩn thận, không khẳng định bản gốc sai. Bản viết lại tránh hẳn bằng cách đọc từ bản chưa sửa.
- **Tập khoá đã cấp chỉ lớn lên.** `seenKeys` của Draft.js là biến cấp module, không bao giờ xoá. Mỗi lần dán, mỗi block mới đều thêm một khoá. Với một trang soạn thảo mở cả ngày thì vẫn nhỏ (mỗi khoá vài byte), nhưng nó cũng không chặn trùng với khoá đã có sẵn trong tài liệu được tải từ máy chủ, vì những khoá đó không đi qua `generateRandomKey` của phiên này. Xác suất trùng thấp (2²⁴ giá trị), không phải bằng không.
- **Chế độ đoán từ block đầu.** Map rỗng thì `first()` là `undefined`, rơi vào nhánh phẳng, trả map rỗng; không sao. Map trộn hai loại block thì quyết định theo block đầu.
- **Vùng chọn sau khi dán.** Đổi khoá xong thì code dán phải đặt vùng chọn theo khoá mới. Draft.js làm điều đó trong `insertFragmentIntoContentState`, ngoài phạm vi bài này.

## Dùng trong dự án

```ts
import { createKeyGen, rekeyTree, sliceBlocks, type TreeBlock } from './rekeyTree';

const gen = createKeyGen();

function copySelection(doc: Map<string, TreeBlock>, fromKey: string, toKey: string) {
  return sliceBlocks(doc, fromKey, toKey);
}

function paste(doc: Map<string, TreeBlock>, fragment: Map<string, TreeBlock>, afterKey: string) {
  const fresh = rekeyTree(fragment, gen);
  // nối các gốc của `fresh` vào sau `afterKey`, rồi chèn vào map theo thứ tự
  return insertAfter(doc, afterKey, fresh);
}
```

Hợp với mọi cấu trúc cây lưu bằng id thay vì con trỏ: danh sách việc có việc con, sơ đồ tổ chức, cây thư mục trong một store phẳng kiểu Redux. Mỗi khi "nhân bản một nhánh", cùng một bài toán xuất hiện.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { checkLinks, createKeyGen, rekeyFlat, rekeyTree, sliceBlocks, type TreeBlock } from './rekeyTree';

const T = (key: string, parent: string | null, children: string[], prev: string | null, next: string | null): TreeBlock => ({ key, text: key, parent, children, prevSibling: prev, nextSibling: next });

const doc = new Map<string, TreeBlock>([
  ['A', T('A', null, ['A1', 'A2'], null, 'B')],
  ['A1', T('A1', 'A', [], null, 'A2')],
  ['A2', T('A2', 'A', ['A2x'], 'A1', null)],
  ['A2x', T('A2x', 'A2', [], null, null)],
  ['B', T('B', null, [], 'A', null)],
]);

describe('rekeyTree', () => {
  it('đổi khoá cả cây mà mọi liên kết vẫn khớp', () => {
    const out = rekeyTree(doc, createKeyGen());
    expect(checkLinks(out)).toEqual([]);
    expect([...out.values()].map((b) => b.text)).toEqual(['A', 'A1', 'A2', 'A2x', 'B']);
    expect([...out.keys()].some((k) => doc.has(k))).toBe(false);
  });

  it('đoạn cắt giữa cây: liên kết ra ngoài bị cắt, gốc mồ côi được nối', () => {
    const out = rekeyTree(sliceBlocks(doc, 'A2', 'B'), createKeyGen());
    expect(checkLinks(out)).toEqual([]);
    const roots = [...out.values()].filter((b) => b.parent === null);
    expect(roots.map((b) => b.text)).toEqual(['A2', 'B']);
    expect(roots[0].nextSibling).toBe(roots[1].key);
    expect(roots[0].prevSibling).toBeNull();
  });

  it('đọc từ bản đang sửa thì cây bị dẹt', () => {
    const out = rekeyTree(doc, createKeyGen(), { readWorking: true });
    expect(checkLinks(out).length).toBeGreaterThan(0);
  });

  it('chỉ đổi khoá trên cây thì liên kết trỏ vào khoá cũ', () => {
    expect(checkLinks(rekeyFlat(doc, createKeyGen())).length).toBeGreaterThan(0);
  });

  it('khoá không trùng và không trông giống số', () => {
    const vals = [0.5, 0.5, 0.0000001, 0.75];
    let i = 0;
    const gen = createKeyGen(() => vals[i++]);
    const a = gen(), b = gen();
    expect(a).not.toBe(b);
    expect(Number.isNaN(Number(a)) && Number.isNaN(Number(b))).toBe(true);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Draft.js** (MIT) là nơi đoạn code này sống. Chế độ cây chưa bao giờ ra khỏi giai đoạn thử nghiệm, và Meta đã chuyển sang Lexical.
- **Lexical.** Mỗi node có `__key` do trình soạn thảo cấp, cây lưu bằng liên kết `__parent`, `__prev`, `__next`, `__first`, `__last` (cũng là khoá). Khi dán, Lexical tạo node mới từ dữ liệu đã tuần tự hoá, nên khoá mới có ngay từ lúc tạo, không cần đổi khoá sau.
- **ProseMirror.** Node là đối tượng bất biến không có id; vị trí là số nguyên trong tài liệu. Không có bài toán đổi khoá.
- **`structuredClone`.** Sao chép được object có tham chiếu vòng, nhưng không biết khoá nào cần đổi; với cây lưu bằng id thì vẫn phải tự làm như bài này.
- Trong series: [#199 cây lá của khối chữ trong Draft.js](/blogs/facebook-draft-block-tree-leaves), [#149 dán HTML vào trình soạn thảo](/blogs/facebook-draft-paste-html), [#156 thực thể bất biến và có thể sửa trong Draft.js](/blogs/facebook-draft-entity-mutability).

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
- **#207 Đổi khoá cả cây khối Draft.js** (bài này)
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




