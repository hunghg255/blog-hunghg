---
title: 'Học từ Facebook #200: Gõ bằng bộ gõ trong Draft.js, để trình duyệt tự sửa DOM rồi mới chép vào mô hình'
description: 'Gõ "bạn" bằng Telex là gõ b-a-n-j: trong lúc đó chữ trên màn hình đổi liên tục và chưa phải chữ cuối. Draft.js không cố vẽ lại từng bước. Nó để trình duyệt tự sửa DOM, dùng MutationObserver ghi lại lá nào bị sửa, chờ 20 ms sau compositionend rồi chép chữ của từng lá vào mô hình và vẽ lại. Bài này đọc DraftEditorCompositionHandler, DOMObserver, DraftOffsetKey và viết lại.'
date: '2026-12-14T10:00'
series: facebook
seriesOrder: 200
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-draft-ime-composition.png
tags: ['facebook', 'draft-js', 'ime', 'contenteditable', 'javascript']
---

Một ô soạn thảo do React vẽ có một nguyên tắc: mô hình là nguồn sự thật, DOM chỉ là bản vẽ. Mỗi phím bấm sửa mô hình, rồi React vẽ lại. Bộ gõ (IME) phá nguyên tắc đó. Khi bạn gõ "bạn" bằng Telex, trình duyệt bắn `compositionstart`, rồi chữ trên màn hình lần lượt là "b", "ba", "ban", "bạn", rồi `compositionend`. Trong khoảng giữa, nút chữ đang được bộ gõ giữ. Nếu ô soạn thảo ghi đè nút đó, phiên gõ ghép có thể bị cắt giữa chừng.

Draft.js (MIT, trong `all.js` của [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase)) xử lý bằng cách đổi vai: trong lúc gõ ghép, DOM là nguồn sự thật. `DraftEditorCompositionHandler` không xử lý từng bước. Nó để trình duyệt sửa, ghi lại bằng `DOMObserver`, và chỉ chép vào mô hình khi gõ xong.

> [!TIP]
> **Tóm tắt**
> - Mỗi lá (span) của ô soạn thảo mang `data-offset-key = "khoáKhối-sốDecorator-sốLá"`. Đây là địa chỉ của lá trong cây hai tầng ở [#199 bài về cây lá](/blogs/facebook-draft-block-tree-leaves).
> - `compositionstart`: bật một `MutationObserver` trên vùng soạn thảo. Mỗi thay đổi được đổi thành "offset key của lá chứa nó → chữ mới của lá". Thay đổi sau đè thay đổi trước.
> - `compositionend`: chưa chốt ngay, chờ 20 ms. Nếu trong 20 ms đó có `compositionstart` mới (chữ kế tiếp), thì đợi tiếp.
> - Chốt: với mỗi lá bị sửa, thay đoạn `[start, end)` của lá trong mô hình bằng chữ mới, giữ kiểu chữ ở đầu lá. Đọc lại vùng chọn từ DOM, rồi vẽ lại toàn bộ để bỏ những gì trình duyệt đã tự sửa.
> - Trong lúc gõ ghép: chặn phím mũi tên trái/phải và Enter.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/ime-composition" title="Demo ime-composition" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/ime-composition" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/imeComposition.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/imeComposition.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Gõ có dấu bằng bộ gõ của máy vào ô, hoặc bấm "Mô phỏng gõ Telex". Nút mô phỏng sửa thẳng nút chữ như bộ gõ làm: "bna", "ban", "banj", "bạn". Ô "Lá bị sửa (đang ghi)" tăng trong lúc gõ ghép, còn mô hình bên dưới vẫn là chữ cũ. Sau `compositionend` và 20 ms, log in ra lá nào được thay bằng chữ gì, và mô hình đổi theo. Chữ "chao" in đậm vẫn đậm sau khi bạn sửa nó thành "chào", vì chữ mới lấy kiểu ở đầu lá. Gõ không qua bộ gõ (chữ không dấu) đi đường thường: chặn `beforeinput`, sửa mô hình, vẽ lại.

## Facebook làm thế nào?

### Hai cờ và một bộ quan sát

```js
// DraftEditorCompositionHandler (rút gọn)
var RESOLVE_DELAY = 20, resolved = false, stillComposing = false, domObserver = null;

function startDOMObserver(editor) {
  if (!domObserver) {
    domObserver = new DOMObserver(getContentEditableContainer(editor));
    domObserver.start();
  }
}

var handler = {
  onCompositionStart(editor) { stillComposing = true; startDOMObserver(editor); },
  onCompositionEnd(editor) {
    resolved = false;
    stillComposing = false;
    setTimeout(() => { if (!resolved) handler.resolveComposition(editor); }, RESOLVE_DELAY);
  },
  onKeyDown(editor, e) {
    if (!stillComposing) {
      if (!resolved) handler.resolveComposition(editor);
      editor._onKeyDown(e);
      return;
    }
    if (e.which === Keys.RIGHT || e.which === Keys.LEFT) e.preventDefault();
  },
  onKeyPress(editor, e) { if (e.which === Keys.RETURN) e.preventDefault(); },
};
```

Ba biến nằm ở cấp module, dùng chung cho mọi ô soạn thảo trên trang. Tôi đoán điều này ổn vì tại một thời điểm chỉ một ô có thể đang gõ ghép. Bộ xử lý này chỉ được dùng khi ô soạn thảo đã vào "chế độ gõ ghép" (Draft đổi bộ xử lý sự kiện theo chế độ), nên `onKeyPress` chặn Enter không cần kiểm tra cờ.

Về con số 20, mã nguồn công khai của Draft.js (bản `.js.flow` [trên unpkg](https://unpkg.com/@wix/design-system@1.306.0/dist/node_modules/draft-js/lib/DraftEditorCompositionHandler.js.flow)) chú thích: độ trễ này cho phép `compositionstart` bắn lại ngay sau `compositionend`, dùng cho tiếng Hàn, vì Safari 7.1+ bắn `compositionstart` chậm hơn Chrome và Firefox, khiến chữ bị chốt và vẽ lại sớm hơn mong muốn.

### Bộ quan sát DOM

```js
// DOMObserver (rút gọn)
var OPTIONS = { subtree: true, characterData: true, childList: true, characterDataOldValue: false, attributes: false };

class DOMObserver {
  constructor(container) {
    this.container = container;
    this.mutations = Map();
    if (window.MutationObserver && !isIE11OrOlder) this.observer = new MutationObserver((ms) => this.registerMutations(ms));
    else this.onCharData = (e) => this.registerMutation({ type: "characterData", target: e.target });
  }
  start() { this.observer ? this.observer.observe(this.container, OPTIONS) : this.container.addEventListener("DOMCharacterDataModified", this.onCharData); }
  stopAndFlushMutations() {
    if (this.observer) { this.registerMutations(this.observer.takeRecords()); this.observer.disconnect(); }
    else this.container.removeEventListener("DOMCharacterDataModified", this.onCharData);
    var out = this.mutations; this.mutations = Map(); return out;
  }
  getMutationTextContent({ type, target, removedNodes }) {
    if (type === "characterData") { if (target.textContent !== "") return target.textContent; }
    else if (type === "childList") {
      if (removedNodes && removedNodes.length) return "";
      if (target.textContent !== "") return target.textContent;
    }
    return null;
  }
  registerMutation(m) {
    var text = this.getMutationTextContent(m);
    if (text != null) this.mutations = this.mutations.set(nullthrows(findAncestorOffsetKey(m.target)), text);
  }
}
```

`takeRecords()` lấy những thay đổi đã xảy ra nhưng callback chưa kịp chạy, nên lúc dừng không sót gì. `findAncestorOffsetKey` đi ngược lên cha cho tới khi gặp phần tử có offset key. Trên IE (11 trở xuống), bộ quan sát dùng sự kiện `DOMCharacterDataModified` đời cũ và bỏ dấu xuống dòng khỏi chữ.

### Offset key

```js
// DraftOffsetKey (gần như nguyên bản)
encode(blockKey, decoratorKey, leafKey) { return blockKey + "-" + decoratorKey + "-" + leafKey; }
decode(key) {
  var parts = key.split("-").reverse();
  return { blockKey: parts.slice(2).reverse().join("-"), decoratorKey: parseInt(parts[1], 10), leafKey: parseInt(parts[0], 10) };
}
```

Tách từ phải sang, nên khoá khối có dấu `-` vẫn đúng.

### Chốt

```js
// resolveComposition (rút gọn)
resolveComposition(editor) {
  if (stillComposing) return;
  var mutations = nullthrows(domObserver).stopAndFlushMutations();
  domObserver = null;
  resolved = true;
  var state = EditorState.set(editor._latestEditorState, { inCompositionMode: false });
  editor.exitCurrentMode();
  if (!mutations.size) { editor.update(state); return; }
  var content = state.getCurrentContent();
  mutations.forEach((text, offsetKey) => {
    var { blockKey, decoratorKey, leafKey } = DraftOffsetKey.decode(offsetKey);
    var { start, end } = state.getBlockTree(blockKey).getIn([decoratorKey, "leaves", leafKey]);
    var sel = state.getSelection().merge({ anchorKey: blockKey, focusKey: blockKey, anchorOffset: start, focusOffset: end, isBackward: false });
    var entity = getEntityKeyForSelection(content, sel);
    var style = content.getBlockForKey(blockKey).getInlineStyleAt(start);
    content = DraftModifier.replaceText(content, sel, text, style, entity);
    state = EditorState.set(state, { currentContent: content });
  });
  var { selectionState } = getDraftEditorSelection(state, getContentEditableContainer(editor));
  editor.restoreEditorDOM();
  var next = isIE ? EditorState.forceSelection(state, selectionState) : EditorState.acceptSelection(state, selectionState);
  editor.update(EditorState.push(next, content, "insert-characters"));
}
```

`restoreEditorDOM` vẽ lại ô soạn thảo từ đầu (đổi `key` của nội dung), nên mọi nút chữ do trình duyệt tạo ra trong lúc gõ ghép đều bị bỏ.

## Bên trong: vì sao chép theo lá

Bộ gõ chỉ sửa chữ trong một nút chữ, và mỗi lá của Draft là một span chứa một nút chữ. Vì vậy "chữ mới của nút" chính là "chữ mới của cả lá". Bộ chốt không cần so chuỗi cũ và mới để tìm chỗ khác: nó thay cả đoạn `[start, end)` của lá bằng chữ mới. Lá dài 15 ký tự mà chỉ một ký tự đổi thì cũng thay cả 15, nhưng phép tính đơn giản và luôn đúng.

Thứ tự trong vòng lặp cũng đáng chú ý. Sau mỗi lần thay, `EditorState.set` với nội dung mới làm cây của khối được dựng lại, và lá kế tiếp được tra trong cây mới. Lá vừa thay giữ kiểu chữ ở đầu lá, nên số lá không đổi và `leafKey` cũ vẫn trỏ đúng lá. Tôi suy luận điều này từ cách `BlockTree` gom lá theo kiểu chữ; nếu lá mới vô tình có cùng kiểu với lá bên cạnh thì hai lá sẽ gộp, và `leafKey` sau đó lệch. Với chữ thường (lá cạnh nhau luôn khác kiểu, nếu không đã là một lá) thì điều này không xảy ra, vì chữ mới lấy đúng kiểu của lá cũ.

Entity được giữ bằng `getEntityKeyForSelection`, nên sửa chữ bên trong một link hay một mention bằng bộ gõ không làm mất entity, với điều kiện entity cho phép sửa (xem [#156 xoá chữ quanh thực thể](/blogs/facebook-draft-entity-mutability)).

## Viết lại

::: spoiler `src/lib/imeComposition.ts`: offset key, sổ thay đổi, hàm chốt thuần, máy trạng thái gõ ghép

```ts /**
 * Viết lại ý tưởng của `DraftEditorCompositionHandler` + `DOMObserver` + `DraftOffsetKey` (Draft.js, MIT):
 * gõ bằng bộ gõ (IME: Telex, Pinyin, Kana...) trong một ô soạn thảo do React vẽ.
 * - Trong lúc gõ ghép (compositionstart … compositionend), trình soạn thảo KHÔNG đụng vào DOM, để
 *   trình duyệt tự sửa nút chữ. Một MutationObserver ghi lại nút nào bị sửa;
 * - mỗi lá (span) mang `data-offset-key = "blockKey-decoratorKey-leafKey"`, nên mỗi thay đổi biết nó
 *   thuộc lá nào. Thay đổi sau cùng của cùng một lá đè lên thay đổi trước;
 * - compositionend chưa chốt ngay: chờ 20 ms, vì có trình duyệt bắn compositionend rồi lại
 *   compositionstart cho chữ kế tiếp. Một phím bấm thường trong lúc chờ thì chốt luôn;
 * - lúc chốt: mỗi lá bị sửa được thay bằng chữ mới trong DOM, giữ kiểu chữ ở đầu lá. Sau đó vẽ lại.
 * Khác bản gốc: không phụ thuộc React hay Immutable; trạng thái nằm trong một đối tượng thay vì biến
 * cấp module; có hàm chốt thuần để kiểm thử.
 */

import { generateTree, type Block, type CompositeDecorator } from './blockTree';

const SEP = '-';

export function encodeOffsetKey(blockKey: string, decoratorKey: number, leafKey: number): string {
  return blockKey + SEP + decoratorKey + SEP + leafKey;
}

/** Tách từ phải sang trái, nên khoá khối được phép chứa dấu "-". */
export function decodeOffsetKey(key: string): { blockKey: string; decoratorKey: number; leafKey: number } {
  const parts = key.split(SEP);
  const leafKey = parseInt(parts.pop() ?? '', 10);
  const decoratorKey = parseInt(parts.pop() ?? '', 10);
  return { blockKey: parts.join(SEP), decoratorKey, leafKey };
}

/** Phần cần thiết của một MutationRecord, đã đổi nút đích thành offset key của lá chứa nó. */
export interface MutationLike {
  type: 'characterData' | 'childList';
  /** textContent của nút đích sau khi sửa */
  text: string;
  /** số nút bị gỡ (chỉ với childList) */
  removedCount?: number;
  offsetKey: string | null;
}

/** Chữ mới của lá, hoặc null nếu thay đổi này không nói gì về chữ. */
export function mutationText(m: MutationLike): string | null {
  if (m.type === 'characterData') return m.text !== '' ? m.text : null;
  if (m.removedCount) return ''; // nút chữ bị gỡ hẳn: lá thành rỗng
  return m.text !== '' ? m.text : null;
}

/** Sổ thay đổi: offset key → chữ cuối cùng. Tương đương phần `registerMutation` của DOMObserver. */
export class MutationLog {
  private map = new Map<string, string>();
  add(m: MutationLike): void {
    const text = mutationText(m);
    if (text == null) return;
    if (m.offsetKey == null) throw new Error('mutation ngoài lá: không tìm được data-offset-key');
    this.map.delete(m.offsetKey); // giữ thứ tự theo lần sửa cuối
    this.map.set(m.offsetKey, text);
  }
  flush(): Map<string, string> {
    const out = this.map;
    this.map = new Map();
    return out;
  }
  get size() {
    return this.map.size;
  }
}

function replaceRange(block: Block, start: number, end: number, text: string): Block {
  const style = block.chars[start] ?? block.chars[start - 1] ?? block.chars[0];
  const fill = style ? Array.from({ length: text.length }, () => style) : [];
  return {
    ...block,
    text: block.text.slice(0, start) + text + block.text.slice(end),
    chars: [...block.chars.slice(0, start), ...fill, ...block.chars.slice(end)],
  };
}

export interface ApplyReport {
  applied: { offsetKey: string; start: number; end: number; text: string }[];
  skipped: string[];
}

/**
 * Chốt: thay chữ của từng lá bị sửa. Cây được dựng lại sau mỗi lần thay (như bản gốc), vì lá thay xong
 * giữ kiểu ở đầu lá nên số lá không đổi và leafKey cũ vẫn trỏ đúng lá.
 */
export function applyMutations(
  blocks: Record<string, Block>,
  mutations: Map<string, string>,
  decorator?: CompositeDecorator<unknown> | null,
  report: ApplyReport = { applied: [], skipped: [] },
): Record<string, Block> {
  const out = { ...blocks };
  for (const [offsetKey, text] of mutations) {
    const { blockKey, decoratorKey, leafKey } = decodeOffsetKey(offsetKey);
    const block = out[blockKey];
    const leaf = block ? generateTree(block, decorator)[decoratorKey]?.leaves[leafKey] : undefined;
    if (!block || !leaf) {
      report.skipped.push(offsetKey);
      continue;
    }
    out[blockKey] = replaceRange(block, leaf.start, leaf.end, text);
    report.applied.push({ offsetKey, start: leaf.start, end: leaf.end, text });
  }
  return out;
}

export interface CompositionOptions {
  /** Bắt đầu ghi thay đổi DOM (tạo MutationObserver). */
  startObserving: () => void;
  /** Dừng ghi và trả các thay đổi đã gom. */
  stopAndFlush: () => Map<string, string>;
  /** Nhận thay đổi đã gom; rỗng nghĩa là chỉ cần thoát chế độ gõ ghép. */
  commit: (mutations: Map<string, string>) => void;
  delay?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
}

export type KeyDecision = 'pass' | 'prevent';

/** Máy trạng thái của lúc gõ ghép. Một đối tượng cho mỗi ô soạn thảo. */
export class CompositionController {
  composing = false;
  /** đã chốt sau compositionend gần nhất chưa */
  resolved = true;
  private observing = false;
  private readonly opts: CompositionOptions;
  private readonly delay: number;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;

  constructor(opts: CompositionOptions) {
    this.opts = opts;
    this.delay = opts.delay ?? 20;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  }

  onCompositionStart(): void {
    this.composing = true;
    if (!this.observing) {
      this.observing = true;
      this.opts.startObserving();
    }
  }

  onCompositionEnd(): void {
    this.resolved = false;
    this.composing = false;
    this.setTimer(() => {
      if (!this.resolved) this.resolve();
    }, this.delay);
  }

  /** Trả 'prevent' cho phím phải chặn. Phím thường khi không gõ ghép thì chốt trước rồi cho qua. */
  onKeyDown(key: string): KeyDecision {
    if (!this.composing) {
      if (!this.resolved) this.resolve();
      return 'pass';
    }
    return key === 'ArrowLeft' || key === 'ArrowRight' ? 'prevent' : 'pass';
  }

  onKeyPress(key: string): KeyDecision {
    return key === 'Enter' && this.composing ? 'prevent' : 'pass';
  }

  resolve(): void {
    if (this.composing) return;
    const mutations = this.observing ? this.opts.stopAndFlush() : new Map<string, string>();
    this.observing = false;
    this.resolved = true;
    this.opts.commit(mutations);
  }
}
```

:::

## Đi qua code

- **`encodeOffsetKey`, `decodeOffsetKey`** giữ đúng dạng của Draft, tách từ phải sang.
- **`MutationLike`** là phần cần thiết của một `MutationRecord`, với nút đích đã đổi thành offset key. Nhờ vậy phần logic chạy được ngoài trình duyệt; phần gọi `MutationObserver` nằm trong demo.
- **`mutationText`** chép đúng ba nhánh của `getMutationTextContent`: chữ rỗng thì bỏ qua, nút bị gỡ thì lá thành rỗng.
- **`MutationLog`** là `Map` với thay đổi sau đè thay đổi trước. Tôi xoá khoá rồi đặt lại để thứ tự trong `Map` là thứ tự sửa lần cuối; bản gốc dùng `Immutable.Map`, giữ vị trí lần đặt đầu tiên. Thứ tự này chỉ quan trọng khi hai lá cùng khối đổi độ dài, và kết quả vẫn đúng vì cây được dựng lại sau mỗi lần thay.
- **`applyMutations`** là phần chốt dạng hàm thuần: nhận các khối và các thay đổi, trả các khối mới. Offset key trỏ tới lá không tồn tại thì ghi vào `skipped` thay vì ném lỗi.
- **`CompositionController`** giữ hai cờ `composing` và `resolved` trong một đối tượng cho mỗi ô soạn thảo. Bản gốc không cần kiểm tra bộ quan sát đã bật chưa vì chỉ được gọi trong chế độ gõ ghép; bản này có cờ `observing` để gọi `resolve` lúc nào cũng an toàn.

## Tại sao không làm cách khác?

**Xử lý từng `input` như phím thường.** Mỗi bước của bộ gõ bắn `beforeinput`/`input` với `inputType = "insertCompositionText"`. Sửa mô hình theo từng bước rồi để React vẽ lại là ghi đè nút chữ đang ghép. Spec Input Events Level 2 còn quy định `insertCompositionText` không huỷ được bằng `preventDefault`, nên không thể chặn rồi tự làm như với chữ thường.

**So chuỗi cả ô sau `compositionend`.** Đọc `textContent` của cả vùng soạn thảo rồi so với mô hình để tìm chỗ khác. Đúng với văn bản thuần, nhưng không biết chữ mới thuộc khối nào, lá nào, kiểu chữ gì. Offset key trả lời cả ba câu.

**Chốt ngay ở `compositionend`.** Chú thích trong mã nguồn đã nói lý do: với tiếng Hàn trên Safari, chữ kế tiếp bắt đầu ngay sau và việc vẽ lại sớm làm hỏng nó.

**Dùng `EditContext` API.** API mới (hiện có trên Chrome và Edge) cho trang nhận chữ từ bộ gõ mà không cần contenteditable, giải quyết tận gốc. Khi chưa có trên mọi trình duyệt thì cách của Draft vẫn cần.

## Edge case và cạm bẫy

- **Phím bấm trong 20 ms.** Gõ xong một chữ rồi bấm phím ngay, `onKeyDown` chốt trước rồi mới xử lý phím, nên phím không chạy trên mô hình cũ.
- **Hẹn giờ cũ chạy sau khi đã chốt.** Cờ `resolved` chặn chốt lần hai. Nếu có `compositionstart` mới trước khi hẹn giờ chạy, `resolve` thấy đang gõ ghép và không làm gì.
- **Trình duyệt tạo nút chữ mới.** Gõ ghép ở đầu một lá, có trình duyệt tạo nút chữ riêng bên ngoài span. Chú thích của Draft nói đó là lý do luôn vẽ lại toàn bộ sau khi chốt. Nút chữ nằm ngoài mọi lá thì `findAncestorOffsetKey` trả null và `nullthrows` ném lỗi; bản viết lại ném lỗi có thông báo.
- **Mất focus và vùng chọn khi vẽ lại.** Đặt lại `innerHTML` đưa con trỏ về đầu ô. Vì vậy vùng chọn được đọc từ DOM **trước** khi vẽ lại, và đặt lại sau (demo dùng hàm ở [#201 bài vùng chọn thành số ký tự](/blogs/facebook-selection-text-offsets)).
- **Mũi tên trong lúc gõ ghép.** Draft chặn trái/phải vì di con trỏ giữa phiên gõ ghép làm vùng chọn trong mô hình và trong DOM lệch nhau. Bộ gõ tiếng Nhật dùng mũi tên để chọn cụm từ; tôi đoán phím đó được bộ gõ xử lý trước, còn việc chặn chỉ ngăn ô soạn thảo tự di con trỏ.
- **Hai ô soạn thảo.** Biến cấp module trong bản gốc dùng chung cho cả trang. Bản viết lại tạo một bộ điều khiển cho mỗi ô.

## Dùng trong dự án

Nếu bạn tự làm một ô soạn thảo trên contenteditable, quy tắc chung rút ra từ đây:

```ts
const ctl = new CompositionController({
  startObserving: () => observer.observe(root, { subtree: true, characterData: true, childList: true }),
  stopAndFlush: () => {
    observer.takeRecords().forEach(record);
    observer.disconnect();
    return log.flush();
  },
  commit: (mutations) => {
    const sel = getOffsets(root, readDomSelection(window)!);
    setBlocks((b) => applyMutations(b, mutations, decorator));
    remount(); // đổi key để bỏ DOM do trình duyệt sửa
    restoreSelection(sel);
  },
});

root.addEventListener('compositionstart', () => ctl.onCompositionStart());
root.addEventListener('compositionend', () => ctl.onCompositionEnd());
root.addEventListener('keydown', (e) => ctl.onKeyDown(e.key) === 'prevent' && e.preventDefault());
```

Với ô nhập đơn giản (`<input>`, `<textarea>`), không cần gì cả: trình duyệt lo hết. Điều cần nhớ ở đó là đừng xử lý Enter để gửi khi `event.isComposing` đang là true.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { plainBlock, styleRange } from './blockTree';
import { CompositionController, MutationLog, applyMutations, decodeOffsetKey, encodeOffsetKey } from './imeComposition';

describe('imeComposition', () => {
  it('offset key tách từ phải sang', () => {
    expect(decodeOffsetKey(encodeOffsetKey('a-b', 2, 3))).toEqual({ blockKey: 'a-b', decoratorKey: 2, leafKey: 3 });
  });

  it('thay đổi sau đè thay đổi trước, chữ rỗng bỏ qua', () => {
    const log = new MutationLog();
    log.add({ type: 'characterData', text: 'chaof', offsetKey: 'k-0-1' });
    log.add({ type: 'characterData', text: 'chào', offsetKey: 'k-0-1' });
    log.add({ type: 'characterData', text: '', offsetKey: 'k-0-0' });
    expect([...log.flush()]).toEqual([['k-0-1', 'chào']]);
  });

  it('chốt giữ kiểu chữ ở đầu lá', () => {
    const b = styleRange(plainBlock('k', 'Xin chao ban'), 4, 8, 'BOLD');
    const out = applyMutations({ k: b }, new Map([['k-0-1', 'chào'], ['k-0-2', ' bạn']]));
    expect(out.k.text).toBe('Xin chào bạn');
    expect(out.k.chars[5].style).toEqual(['BOLD']);
    expect(out.k.chars[9].style).toEqual([]);
  });

  it('chờ 20 ms, chữ kế tiếp bắt đầu thì đợi tiếp, phím thường chốt luôn', () => {
    const timers: (() => void)[] = [];
    const commits: number[] = [];
    const c = new CompositionController({
      startObserving: () => {},
      stopAndFlush: () => new Map([['k-0-0', 'đ']]),
      commit: (m) => commits.push(m.size),
      setTimer: (fn) => timers.push(fn),
    });
    c.onCompositionStart();
    expect(c.onKeyDown('ArrowLeft')).toBe('prevent');
    c.onCompositionEnd();
    c.onCompositionStart();
    timers.shift()!();
    expect(commits).toEqual([]);
    c.onCompositionEnd();
    c.onKeyDown('a');
    expect(commits).toEqual([1]);
    timers.shift()!();
    expect(commits).toEqual([1]);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Slate, Lexical, ProseMirror.** Cả ba đều có nhánh xử lý riêng cho gõ ghép. ProseMirror đọc lại đoạn DOM bị sửa bằng `MutationObserver`, gần với cách của Draft.
- **Input Events Level 2.** `beforeinput` với `inputType` cho phép chặn và tự xử lý phần lớn thao tác sửa chữ, trừ `insertCompositionText`.
- **EditContext API.** Tách việc nhận chữ khỏi DOM: trang tự vẽ, trình duyệt chỉ báo chữ từ bộ gõ.
- **`event.isComposing`.** Có trên `KeyboardEvent` và `InputEvent`, dùng để biết phím đang thuộc phiên gõ ghép.
- Trong series: [#199 cây lá của khối chữ](/blogs/facebook-draft-block-tree-leaves), [#196 vùng chọn ngược trong Draft.js](/blogs/facebook-draft-directional-selection), [#190 đổi :) thành emoji đúng lúc](/blogs/facebook-emoticon-boundary-replace), [#201 vùng chọn thành số ký tự](/blogs/facebook-selection-text-offsets).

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

- **#200 Gõ bằng bộ gõ trong Draft.js** (bài này)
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




