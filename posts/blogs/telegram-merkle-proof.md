---
title: 'Học từ Telegram #48: Giữ 32 byte mà kiểm được, và sửa được, cả một cây dữ liệu'
description: 'Cuộc gọi nhóm mã hoá của Telegram để server giữ trạng thái, còn mỗi máy chỉ giữ một mã băm. Cây Merkle cắt tỉa cho phép đọc và ghi khi chỉ cầm vài nhánh.'
date: '2027-01-01T08:46'
series: telegram
seriesOrder: 48
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-merkle-proof.png
tags: ['telegram', 'security', 'data-structures', 'merkle-tree', 'cryptography']
---

Bảng điểm có 600 người chơi nằm trên server. Bạn hỏi điểm của một người. Làm sao biết server không nói dối? Tải cả bảng về rồi tính lại mã băm thì được, nhưng thế thì hỏi làm gì nữa.

Cuộc gọi nhóm mã hoá đầu cuối của Telegram gặp đúng bài toán này: danh sách người tham gia và khoá nằm ở server, mà server là bên **không được tin**. Lời giải là cây Merkle, thêm một chi tiết hay hiếm khi được nhắc tới: bằng chứng server gửi về **chính là một cái cây** đã cắt bớt nhánh. Đọc được, và còn **ghi được** trên đó, ra đúng mã băm gốc mới mà không cần phần còn lại.

> [!TIP]
> **Tóm tắt**
> - Mỗi nút băm từ hai nút con. Mã băm gốc 32 byte đại diện cho toàn bộ dữ liệu.
> - Bằng chứng = cây gốc, mọi nhánh không liên quan thay bằng mã băm của nó.
> - Cùng một hàm `get` và `set` chạy được trên cây đầy đủ lẫn cây đã cắt. Chạm vào nhánh đã cắt thì báo lỗi.
> - Người nhận phải **tự tính lại** mọi mã băm, không dùng con số server ghi sẵn.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-merkle-proof" title="Demo tg-merkle-proof" loading="lazy" style="height: 520px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-merkle-proof" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgProofTrie.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgProofTrie.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Kéo chọn một người chơi rồi bấm **Hỏi điểm**. So hai ô: cả cây nặng bao nhiêu, bằng chứng nặng bao nhiêu. Kéo quá 600 để hỏi người không tồn tại: server chứng minh được cả điều **không có**. **Hỏi khi server nói dối** sửa điểm trong bằng chứng, và bị bắt. **Ghi điểm mới** cho client tự tính mã băm gốc mới chỉ từ bằng chứng, rồi so với server.

## Telegram làm thế nào?

### Bốn loại nút

[TrieNode](https://github.com/tdlib/td/blob/61f2c63ee8/tde2e/td/e2e/Trie.cpp#L23-L37) có bốn loại: rỗng, lá, nút trong, và **đã cắt**. Ba loại đầu tự tính mã băm khi tạo. Loại thứ tư chỉ nhận một mã băm có sẵn.

[store_for_hash](https://github.com/tdlib/td/blob/61f2c63ee8/tde2e/td/e2e/Trie.cpp#L71-L91) cho thấy cái gì được băm. Với nút trong:

```cpp
store(inner.prefix, storer);
store(inner.left->hash, storer);
store(inner.right->hash, storer);
```

Chỉ mã băm của con, không phải nội dung của con. Vì vậy thay con bằng nút đã cắt thì mã băm của cha **không đổi**. Cả kỹ thuật nằm ở dòng này.

### Cắt tỉa

[prune_node](https://github.com/tdlib/td/blob/61f2c63ee8/tde2e/td/e2e/Trie.cpp#L219-L260) đi từ gốc xuống cùng danh sách khoá cần giữ. Ở mỗi nút, khoá nào rẽ trái đi trái, rẽ phải đi phải. Nhánh không còn khoá nào thì thành nút đã cắt:

```cpp
if (keys.empty()) {
  return std::make_shared<TrieNode>(n->hash);
}
```

### Ghi trên cây đã cắt

Tài liệu [Blockchain.md](https://github.com/tdlib/td/blob/61f2c63ee8/tde2e/td/e2e/Blockchain.md) ghi rõ cây đã cắt cho phép `get` với các khoá đã chọn, và `set` các khoá đó để ra một cây đã cắt mới. [set](https://github.com/tdlib/td/blob/61f2c63ee8/tde2e/td/e2e/Trie.cpp#L104-L167) không có nhánh xử lý riêng nào cho việc này: nó tạo nút mới dọc đường đi, còn nhánh không đụng tới thì dùng lại nguyên.

Nút đã cắt còn một vai nữa. Với server, nó mang **vị trí trong file** ([try_load](https://github.com/tdlib/td/blob/61f2c63ee8/tde2e/td/e2e/Trie.cpp#L50-L69)): chạm tới thì nạp từ đĩa, và kiểm mã băm luôn. Cùng một kiểu nút vừa là "tôi không có phần này" vừa là "tôi chưa nạp phần này".

## Cơ chế bên dưới

```mermaid
flowchart TD
  R[gốc: client giữ mã băm này] --> A[nút trong]
  R --> X[đã cắt: chỉ còn mã băm]
  A --> Y[đã cắt: chỉ còn mã băm]
  A --> B[nút trong]
  B --> L[lá cần đọc]
  B --> Z[đã cắt: chỉ còn mã băm]
```

Cây cân thì đường từ gốc tới lá dài cỡ log₂(n). Một triệu phần tử cần khoảng 20 mã băm, tức chưa tới 1KB. Muốn nói dối về một lá, server phải tìm một nội dung khác có cùng SHA-256, việc mà hiện chưa ai làm được.

Đây là cây **nén tiền tố** (Patricia): đoạn đường không có ngã rẽ gộp vào một nút qua trường `prefix`. Nhờ đó số nút tỉ lệ với số khoá, không tỉ lệ với độ dài khoá.

## Viết lại

Cắt tỉa:

```ts title=src/lib/tgProofTrie.ts
/** Giữ đúng đường tới các khoá cần, mọi nhánh khác thay bằng mã băm. */
export function prune(node: Node, keys: string[]): Node {
  if (node.kind === 'empty' || node.kind === 'pruned') return node;
  if (!keys.length) return { kind: 'pruned', hash: node.hash };
  if (node.kind === 'leaf') return node;
  const at = node.prefix.length;
  const inside = keys.filter((bits) => bits.startsWith(node.prefix));
  const side = (bit: string) => inside.filter((bits) => bits[at] === bit).map((bits) => bits.slice(at + 1));
  return { ...node, left: prune(node.left, side('0')), right: prune(node.right, side('1')) };
}
```

Kiểm phía client:

```ts title=src/lib/tgProofTrie.ts
/** Client nhận bằng chứng: tính lại mọi mã băm từ dưới lên, không tin trường `hash` server gửi. */
export async function verify(node: Node, root: string): Promise<Node> {
  const rebuild = async (n: Node): Promise<Node> => {
    if (n.kind === 'leaf') return leaf(n.suffix, n.value);
    if (n.kind === 'inner') return inner(n.prefix, await rebuild(n.left), await rebuild(n.right));
    return n.kind === 'empty' ? EMPTY : { kind: 'pruned', hash: n.hash };
  };
  const rebuilt = await rebuild(node);
  if (rebuilt.hash !== root) throw new Error('Mã băm gốc không khớp');
  return rebuilt;
}
```

Và ghi, chung cho cả hai loại cây:

```ts title=src/lib/tgProofTrie.ts
/** Trả về cây mới, cây cũ còn nguyên. Chạm vào nhánh đã cắt thì báo lỗi thay vì đoán. */
export async function setBits(node: Node, bits: string, value: string): Promise<Node> {
  if (node.kind === 'pruned') throw new Error('Bằng chứng không chứa nhánh này');
  if (node.kind === 'empty') return leaf(bits, value);
  const own = node.kind === 'leaf' ? node.suffix : node.prefix;
  const shared = commonLength(own, bits);
  if (node.kind === 'leaf' && shared === own.length) return leaf(bits, value);
  if (node.kind === 'inner' && shared === own.length) {
    const rest = bits.slice(shared + 1);
    return bits[shared] === '0'
      ? inner(own, await setBits(node.left, rest, value), node.right)
      : inner(own, node.left, await setBits(node.right, rest, value));
  }
  // hai đường tách nhau ở giữa đoạn chung: chèn một nút vào đúng chỗ tách
  const remainder = own.slice(shared + 1);
  const moved = node.kind === 'leaf' ? await leaf(remainder, node.value) : await inner(remainder, node.left, node.right);
  const added = await leaf(bits.slice(shared + 1), value);
  return bits[shared] === '0' ? inner(own.slice(0, shared), added, moved) : inner(own.slice(0, shared), moved, added);
}
```

::: spoiler Xem toàn bộ src/lib/tgProofTrie.ts

```ts title=src/lib/tgProofTrie.ts
/**
 * Cây băm có thể cắt tỉa: client chỉ giữ một mã băm 32 byte mà vẫn kiểm được, và sửa được, từng ô dữ liệu server đưa.
 * Theo ý tưởng Trie trong tde2e của TDLib (trạng thái cuộc gọi nhóm mã hoá đầu cuối). Viết lại từ đầu.
 */
export type Node =
  | { kind: 'empty'; hash: string }
  | { kind: 'leaf'; hash: string; suffix: string; value: string }
  | { kind: 'inner'; hash: string; prefix: string; left: Node; right: Node }
  /** nhánh đã cắt: chỉ còn mã băm, đủ để tính lại gốc nhưng không đọc được gì bên trong */
  | { kind: 'pruned'; hash: string };

const digest = async (text: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, '0')).join('');

// độ dài đi trước nội dung, để "ab" + "c" và "a" + "bc" không thành cùng một chuỗi
const field = (text: string) => `${text.length}:${text}`;

const EMPTY: Node = { kind: 'empty', hash: '0'.repeat(64) };
const leaf = async (suffix: string, value: string): Promise<Node> => ({
  kind: 'leaf',
  suffix,
  value,
  hash: await digest(`leaf${field(suffix)}${field(value)}`),
});
const inner = async (prefix: string, left: Node, right: Node): Promise<Node> => ({
  kind: 'inner',
  prefix,
  left,
  right,
  hash: await digest(`inner${field(prefix)}${left.hash}${right.hash}`),
});

/** Khoá -> dãy bit. Băm trước để cây cân dù khoá có giống nhau tới đâu. */
export const keyBits = async (key: string) =>
  Array.from(await digest(key), (digit) => Number.parseInt(digit, 16).toString(2).padStart(4, '0')).join('');

const commonLength = (a: string, b: string) => {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i;
};

export const emptyTrie = (): Node => EMPTY;

/** Trả về cây mới, cây cũ còn nguyên. Chạm vào nhánh đã cắt thì báo lỗi thay vì đoán. */
export async function setBits(node: Node, bits: string, value: string): Promise<Node> {
  if (node.kind === 'pruned') throw new Error('Bằng chứng không chứa nhánh này');
  if (node.kind === 'empty') return leaf(bits, value);
  const own = node.kind === 'leaf' ? node.suffix : node.prefix;
  const shared = commonLength(own, bits);
  if (node.kind === 'leaf' && shared === own.length) return leaf(bits, value);
  if (node.kind === 'inner' && shared === own.length) {
    const rest = bits.slice(shared + 1);
    return bits[shared] === '0'
      ? inner(own, await setBits(node.left, rest, value), node.right)
      : inner(own, node.left, await setBits(node.right, rest, value));
  }
  // hai đường tách nhau ở giữa đoạn chung: chèn một nút vào đúng chỗ tách
  const remainder = own.slice(shared + 1);
  const moved = node.kind === 'leaf' ? await leaf(remainder, node.value) : await inner(remainder, node.left, node.right);
  const added = await leaf(bits.slice(shared + 1), value);
  return bits[shared] === '0' ? inner(own.slice(0, shared), added, moved) : inner(own.slice(0, shared), moved, added);
}

export function getBits(node: Node, bits: string): string | undefined {
  if (node.kind === 'pruned') throw new Error('Bằng chứng không chứa nhánh này');
  if (node.kind === 'empty') return undefined;
  if (node.kind === 'leaf') return node.suffix === bits ? node.value : undefined;
  if (!bits.startsWith(node.prefix)) return undefined;
  const at = node.prefix.length;
  return getBits(bits[at] === '0' ? node.left : node.right, bits.slice(at + 1));
}

/** Giữ đúng đường tới các khoá cần, mọi nhánh khác thay bằng mã băm. */
export function prune(node: Node, keys: string[]): Node {
  if (node.kind === 'empty' || node.kind === 'pruned') return node;
  if (!keys.length) return { kind: 'pruned', hash: node.hash };
  if (node.kind === 'leaf') return node;
  const at = node.prefix.length;
  const inside = keys.filter((bits) => bits.startsWith(node.prefix));
  const side = (bit: string) => inside.filter((bits) => bits[at] === bit).map((bits) => bits.slice(at + 1));
  return { ...node, left: prune(node.left, side('0')), right: prune(node.right, side('1')) };
}

/** Client nhận bằng chứng: tính lại mọi mã băm từ dưới lên, không tin trường `hash` server gửi. */
export async function verify(node: Node, root: string): Promise<Node> {
  const rebuild = async (n: Node): Promise<Node> => {
    if (n.kind === 'leaf') return leaf(n.suffix, n.value);
    if (n.kind === 'inner') return inner(n.prefix, await rebuild(n.left), await rebuild(n.right));
    return n.kind === 'empty' ? EMPTY : { kind: 'pruned', hash: n.hash };
  };
  const rebuilt = await rebuild(node);
  if (rebuilt.hash !== root) throw new Error('Mã băm gốc không khớp');
  return rebuilt;
}

export function countNodes(node: Node): { full: number; pruned: number } {
  if (node.kind === 'pruned') return { full: 0, pruned: 1 };
  if (node.kind !== 'inner') return { full: 1, pruned: 0 };
  const a = countNodes(node.left);
  const b = countNodes(node.right);
  return { full: a.full + b.full + 1, pruned: a.pruned + b.pruned };
}
```

:::

## Đi qua code

- **`verify` dựng lại cả cây.** Nếu tin trường `hash` có sẵn trong nút nhận về, server chỉ cần sửa lá và để nguyên mã băm. Lỗi này rất dễ mắc vì mọi thứ vẫn chạy bình thường.
- **`field` ghi độ dài trước nội dung.** Nối thẳng thì lá có khoá `ab`, giá trị `c` băm ra giống lá có khoá `a`, giá trị `bc`.
- **Tiền tố `leaf` và `inner`** trong chuỗi băm ngăn việc trình bày một nút trong như thể nó là lá.
- **`keyBits` băm khoá trước** để đường đi ngẫu nhiên. Không băm thì ai chọn được khoá có thể làm cây dài thành một đường thẳng.
- **Không tồn tại cũng là bằng chứng:** đi tới chỗ đáng lẽ có khoá đó mà gặp lá khác, hoặc tiền tố khác.

**Khác bản gốc:** tde2e dùng khoá 32 byte làm đường đi luôn chứ không băm lại; bản này băm vì khoá là chuỗi bất kỳ. Nút đã cắt ở đây không nạp được từ đĩa.

## Edge case và cạm bẫy

- **Dữ liệu cũ vẫn là dữ liệu đúng.** Bằng chứng nói "điều này đúng với mã băm gốc X", không nói X là mới nhất. Cần thêm cách biết gốc mới nhất; Telegram dùng chuỗi khối có chữ ký.
- **Bằng chứng cho phép xoá phải kèm nhánh anh em**, vì xoá một lá làm nút cha biến mất và gộp tiền tố. Bản này không có xoá.
- **WebCrypto trả Promise cho mỗi lần băm.** Cây lớn thì chờ hàng chục nghìn Promise. Dựng cây trên server, hoặc dùng thư viện băm đồng bộ trong worker.
- **Bằng chứng lộ độ sâu**, tức lộ xấp xỉ số phần tử.

## Dùng trong dự án

Dùng khi người đọc không nên phải tin nơi lưu: nhật ký kiểm toán, bảng xếp hạng có giải thưởng, cấu hình phát qua CDN, kết quả bốc thăm. In mã băm gốc ở một nơi công khai, sau đó ai cũng kiểm được từng dòng mà không cần cả bảng.

Cùng cấu trúc còn để **đồng bộ**: hai máy so gốc, khác thì so hai con, chỉ đi xuống nhánh khác nhau. Mười nghìn bản ghi lệch một cái thì khoảng chục lần so là tìm ra.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgProofTrie.test.ts
import { describe, expect, it } from 'vitest';
import { countNodes, emptyTrie, getBits, keyBits, prune, setBits, verify } from './tgProofTrie';

async function build(count: number, order = (a: number, b: number) => a - b) {
  let root = emptyTrie();
  for (const i of Array.from({ length: count }, (_, n) => n).sort(order)) root = await setBits(root, await keyBits(`khoá ${i}`), `giá trị ${i}`);
  return root;
}

describe('proof trie', () => {
  it('cùng dữ liệu thì cùng gốc, bất kể thứ tự ghi', async () => {
    expect((await build(40)).hash).toBe((await build(40, (a, b) => b - a)).hash);
  });

  it('bằng chứng nhỏ vẫn đọc và sửa được, ra đúng gốc mới', async () => {
    const full = await build(300);
    const bits = await keyBits('khoá 42');
    const proof = await verify(prune(full, [bits]), full.hash);
    expect(countNodes(proof).full).toBeLessThan(25);
    expect(getBits(proof, bits)).toBe('giá trị 42');
    expect((await setBits(proof, bits, 'mới')).hash).toBe((await setBits(full, bits, 'mới')).hash);
  });

  it('chứng minh được cả việc KHÔNG có khoá nào đó', async () => {
    const full = await build(50);
    const bits = await keyBits('không hề tồn tại');
    expect(getBits(await verify(prune(full, [bits]), full.hash), bits)).toBe(undefined);
  });

  it('sửa một giá trị trong bằng chứng thì gốc không khớp', async () => {
    const full = await build(50);
    const bits = await keyBits('khoá 7');
    const forged = JSON.parse(JSON.stringify(prune(full, [bits])).replace('giá trị 7', 'giá trị 8'));
    await expect(verify(forged, full.hash)).rejects.toThrow('không khớp');
  });
});
```

:::

## So với thư viện và chuẩn web

- **Git** lưu thư mục dưới dạng cây băm; hai commit chỉ khác ở những nhánh đã sửa.
- **Certificate Transparency** (RFC 6962) dùng cây Merkle để trình duyệt kiểm chứng chỉ đã được ghi công khai.
- **Ethereum** dùng cây tiền tố Merkle cho toàn bộ trạng thái, và `eth_getProof` trả đúng loại bằng chứng này.
- **npm:** `@noble/hashes` có SHA-256 đồng bộ, hợp để dựng cây lớn.

## Nguồn

Đọc từ [TDLib](https://github.com/tdlib/td/tree/61f2c63ee8) (giấy phép Boost 1.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (82 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Mở đầu*

- [Mở đầu: bên trong Telegram Web A](/blogs/learn-from-telegram-source-code)

*Phần 1: dữ liệu và đồng bộ*

- [#1 Gửi tin lạc quan, khớp tin thật bằng randomId](/blogs/telegram-optimistic-send)
- [#2 Lịch sử tin nhắn chia hai đảo](/blogs/telegram-message-history-islands)
- [#3 Lưu global state lúc rảnh, chỉ giữ phần cần](/blogs/telegram-persist-global-state)
- [#4 Gom update realtime theo nhịp animation](/blogs/telegram-realtime-update-batching)
- [#5 Store tự viết và diff danh sách có key](/blogs/telegram-teactn-store-fast-list)

*Phần 2: animation và giao diện*

- [#6 Animation sắp xếp danh sách chat không đo DOM](/blogs/telegram-chat-list-flip)
- [#7 Ảnh bay giữa hai cây DOM trong media viewer](/blogs/telegram-media-viewer-ghost)
- [#8 Bố cục album chọn theo hàm chi phí](/blogs/telegram-album-layout)
- [#9 Giờ gửi nằm gọn trong bong bóng chat](/blogs/telegram-bubble-meta-spacer)
- [#10 Composer biến hình, Transition và gạch chân tab](/blogs/telegram-composer-morph-transition)

*Phần 3: media, mobile, thông báo*

- [#11 Thumbnail 100 byte và viền sticker nén](/blogs/telegram-tiny-thumbnails)
- [#12 Player sticker: DPR, hạ fps, cache khung](/blogs/telegram-lottie-player)
- [#13 Mobile: --vh, bàn phím ảo, nhấn giữ, số điện thoại](/blogs/telegram-mobile-viewport-touch)
- [#14 Web Push không trùng và đánh dấu đã đọc](/blogs/telegram-push-dedupe-read-receipts)

*Phần 4: soạn tin, media, chi tiết UI*

- [#15 Rich text ⇄ entities, thanh định dạng nổi, nháp theo chat](/blogs/telegram-rich-text-entities)
- [#16 Ô nhập tự giãn, emoji phóng to, gom tin theo ngày/người/album](/blogs/telegram-auto-grow-input-grouping)
- [#17 Bảng emoji/sticker chỉ render nhóm đang xem](/blogs/telegram-emoji-picker-virtualization)
- [#18 mediaLoader gộp request, ảnh mờ sang nét, spinner không chớp](/blogs/telegram-media-loader-blur-buffering)
- [#19 Trình phát audio toàn cục và playlist](/blogs/telegram-global-audio-player)
- [#20 UiLoader chạy đua 700ms, ba mức animation](/blogs/telegram-ui-loader-animation-levels)
- [#21 PanZoom bằng matrix() trong media viewer](/blogs/telegram-panzoom-matrix)
- [#22 Ngày dính khi cuộn, khoá cuộn, dừng momentum iOS](/blogs/telegram-sticky-date-scroll-lock)
- [#23 Vùng thả file, nén ảnh trước khi gửi, copy ảnh](/blogs/telegram-drop-zone-compress-copy)
- [#24 Tiêu đề nhấp nháy và favicon đếm tin mới](/blogs/telegram-title-favicon-unread)

*Phần 5: lập lịch, worker, bộ nhớ, khởi động*

- [#25 Cổng chờ animation, xả việc theo lô 6ms](/blogs/telegram-heavy-animation-gate)
- [#26 Bắt layout thrashing bằng getter đã vá](/blogs/telegram-strict-dom-phases)
- [#27 Worker nối thẳng worker bằng MessageChannel](/blogs/telegram-worker-to-worker-port)
- [#28 Đồng hồ chung thay cho tin nhắn từng khung](/blogs/telegram-free-run-clock)
- [#29 Thay instance WASM để trả bộ nhớ](/blogs/telegram-wasm-heap-recycle)
- [#30 Bản chụp giao diện hiện trước khi JS tải xong](/blogs/telegram-boot-snapshot)
- [#31 Làm nóng lúc rảnh, tự giãn theo độ khựng](/blogs/telegram-idle-warmup)
- [#32 Cập nhật thư mục chat bằng so tham chiếu](/blogs/telegram-reference-diff-folders)
- [#33 Tự dò số phần tải song song](/blogs/telegram-adaptive-download-sessions)
- [#34 Web Locks báo tab kia đã đóng hoặc sập](/blogs/telegram-web-locks-peer-alive)

*Phần 6: kỹ thuật mới trong bản cuối 2026*

- [#35 Tô sáng chữ bằng CSS Custom Highlight](/blogs/telegram-css-custom-highlight)
- [#36 Hạn mức CPU có ghi nợ cho widget](/blogs/telegram-cpu-quota-widget)
- [#37 Bong bóng AI trở thành tin thật](/blogs/telegram-ai-stream-draft-adopt)
- [#38 Ước lượng thấp để render đúng một màn hình](/blogs/telegram-first-screen-estimate)
- [#39 Nền loang màu trên canvas 50×50](/blogs/telegram-freeform-gradient)
- [#40 Lớp phủ hiện chữ từng từ trên ô soạn](/blogs/telegram-word-reveal)
- [#41 Bàn giao khoá giải mã, dùng một lần](/blogs/telegram-passcode-key-handoff)
- [#42 Canvas ba màn hình tự dời theo cuộn](/blogs/telegram-shared-canvas-window)

*Phần 7: giao thức, bảo mật, đồng bộ*

- [#43 Giờ server suy từ mọi gói tin](/blogs/telegram-server-clock)
- [#44 Gửi cả chuỗi không chờ, server vẫn chạy đúng thứ tự](/blogs/telegram-invoke-after)
- [#45 Mật khẩu không bao giờ rời máy: SRP](/blogs/telegram-srp-password)
- [#46 Bốn emoji bắt kẻ nghe lén cuộc gọi](/blogs/telegram-emoji-fingerprint)
- [#47 Để file ở CDN mà không cần tin CDN](/blogs/telegram-untrusted-cdn)
- **#48 Cây Merkle cắt tỉa: kiểm và sửa khi chỉ giữ 32 byte** (bài này)
- [#49 Hỏi “có gì đổi không” bằng một con số](/blogs/telegram-list-hash)
- [#50 Link file hết hạn, hỏi lại nơi đã thấy](/blogs/telegram-file-reference)
- [#51 Huỷ việc chung khi người cuối cùng rút lui](/blogs/telegram-shared-abort)

*Phần 8: cấu trúc dữ liệu và lưu trữ*

- [#52 ID chừa chỗ cho tin đang gửi](/blogs/telegram-fractional-id)
- [#53 Danh sách phân trang chỉ hiện tới chỗ chắc chắn](/blogs/telegram-chat-list-frontier)
- [#54 Binlog: rút điện lúc nào cũng mở lại được](/blogs/telegram-binlog)
- [#55 Map lớn mà không khựng khi nới](/blogs/telegram-hash-split)
- [#56 Xếp hạng hay dùng bằng điểm tự phai](/blogs/telegram-decay-rating)
- [#57 Làm tròn phần trăm bình chọn cho công bằng](/blogs/telegram-poll-percent)

*Phần 9: đồ hoạ và chuyển động*

- [#58 Hàng vạn hạt che spoiler chạy trên GPU](/blogs/telegram-spoiler-particles)
- [#59 Tin nhắn tan thành bụi, không cần bộ đệm hạt](/blogs/telegram-dust)
- [#60 Đốm sáng giọng nói bằng đường Bézier khép kín](/blogs/telegram-voice-blob)
- [#61 Nền chữ nhiều dòng bo cả góc lõm](/blogs/telegram-text-background)
- [#62 Đổi đích giữa chừng mà không khựng](/blogs/telegram-velocity-carry)
- [#63 Chữ đổi, chỉ phần khác nhau chuyển động](/blogs/telegram-animated-text)

*Phần 10: hiệu năng, vẽ và bố cục*

- [#64 Gộp lớp hoà trộn thành một ảnh khi đứng yên](/blogs/telegram-bake-layers)
- [#65 Chỉ đo vị trí khi có gì có thể đã đổi](/blogs/telegram-layout-watch)
- [#66 contain: chèn một tin mà không vẽ lại cả nghìn tin](/blogs/telegram-css-contain)
- [#67 Tính bố cục chữ ở luồng khác, áp dụng ở luồng chính](/blogs/telegram-async-layout)
- [#68 Bóng đổ vẽ một lần, kéo giãn cho mọi kích thước](/blogs/telegram-nine-slice)
- [#69 Làm mờ ảnh, bán kính nào cũng một giá](/blogs/telegram-fast-blur)
- [#70 Cache sticker động bằng phần chênh lệch](/blogs/telegram-frame-delta)

*Phần 11: hiệu năng, CPU và cấu trúc dữ liệu*

- [#71 Bảng băm phẳng, khoá nằm liền nhau](/blogs/telegram-flat-map)
- [#72 Nghìn hẹn giờ, một setTimeout](/blogs/telegram-timer-heap)
- [#73 Kéo vùng chọn trên triệu điểm](/blogs/telegram-range-tree)
- [#74 Tách số 62 bit trong vài mili giây](/blogs/telegram-factor-pq)
- [#75 Cái giá của toLocaleTimeString trong vòng lặp](/blogs/telegram-date-format)
- [#76 Đọc ba trường mà không parse cả tin](/blogs/telegram-lazy-record)

*Phần 12: hiệu năng, mạng, lưu trữ và bộ nhớ*

- [#77 Ráp gói mạng mà không chép đi chép lại](/blogs/telegram-byte-chain)
- [#78 Gom nghìn lần ghi vào một giao dịch](/blogs/telegram-write-buffer)
- [#79 Chỉ mục chỉ chứa những dòng cần tìm](/blogs/telegram-partial-index)
- [#80 Cuộn thẳng tới chín năm trước, không tải phần ở giữa](/blogs/telegram-sparse-list)
- [#81 Thả phần nặng của dòng đã cuộn xa](/blogs/telegram-heavy-parts)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
