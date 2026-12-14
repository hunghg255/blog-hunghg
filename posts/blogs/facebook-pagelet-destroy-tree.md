---
title: 'Học từ Facebook #314: Huỷ một vùng trang kéo theo mọi vùng bên trong: tìm vùng con bằng cách hỏi DOM lúc huỷ, nên popup đã portal ra ngoài bị bỏ sót và một hàm dọn lỗi chặn cả phần còn lại'
description: 'PageletSet là sổ đăng ký các vùng trang (pagelet) của Facebook. Huỷ một vùng thì nó quét mọi vùng khác, hỏi DOM xem gốc của vùng đó có nằm trong gốc vùng đang huỷ không, huỷ những vùng tìm thấy rồi mới chạy hàm dọn của mình. Bài này đọc cách làm đó, chỉ ra ba hệ quả (vùng đã chuyển chỗ trong DOM bị sót, chi phí bình phương, một hàm dọn ném lỗi làm dừng cả cây) và viết lại thành một cây vùng chốt quan hệ cha con lúc gắn, huỷ con trước cha, chạy hàm dọn ngược thứ tự và gom lỗi.'
date: '2026-12-24T22:00'
series: facebook
seriesOrder: 314
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-pagelet-destroy-tree.png
tags: ['facebook', 'lifecycle', 'cleanup', 'dom', 'architecture']
---

Trang Facebook cũ được chia thành các "pagelet": cột trái, feed, từng bài trong feed, khung chat. Mỗi vùng được server gửi xuống riêng, gắn vào một phần tử gốc, và tự đăng ký các hàm dọn (gỡ listener, huỷ hẹn giờ, báo cho module khác). Khi một vùng bị thay, ví dụ chuyển trang trong ứng dụng một trang, mọi vùng nằm bên trong nó cũng phải được dọn.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), sổ đăng ký đó là module `PageletSet`. Nó không lưu vùng nào nằm trong vùng nào. Lúc huỷ, nó đi hỏi DOM.

> [!TIP]
> **Tóm tắt**
> - Mỗi vùng có id, phần tử gốc và danh sách hàm dọn. Hàm dọn đầu tiên luôn là một thông báo `pagelet/destroy` qua Arbiter (kênh sự kiện chung của trang).
> - Huỷ một vùng: xoá khỏi sổ, quét mọi vùng còn lại, vùng nào có gốc nằm trong gốc vùng này (`contains`, hoặc `compareDocumentPosition`) thì huỷ trước, sau đó chạy hàm dọn của chính nó theo thứ tự thêm.
> - Vì hỏi DOM lúc huỷ, vùng con đã bị chuyển ra chỗ khác (popup portal ra `body`) không còn "nằm trong" và bị bỏ sót: hàm dọn của nó không bao giờ chạy.
> - Mỗi lần huỷ quét toàn bộ sổ, và việc huỷ lồng nhau quét lại nhiều lần: 200 bài trong feed tốn 20.301 lần hỏi `contains`.
> - Không có `try`: một hàm dọn ném lỗi làm dừng giữa chừng, các vùng còn lại và chính hàm dọn của vùng cha không chạy.
> - Bản viết lại chốt quan hệ cha con lúc gắn gốc (hoặc khai báo tường minh), huỷ theo cây con trước cha, chạy hàm dọn ngược thứ tự thêm và gom lỗi thay vì dừng.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/pagelet-destroy-tree" title="Demo Huỷ một vùng trang kéo theo mọi vùng bên trong" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/pagelet-destroy-tree" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/pageletTree.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/pageletTree.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo dựng cây `body > feed > story1…storyN`, với một vùng `popup` nằm trong `story1`. Chọn "3 bài" hoặc "200 bài", bật hay tắt "Popup đã portal ra body" và "Hàm dọn của bài 2 ném lỗi", rồi bấm "Huỷ vùng feed". Mỗi lần bấm, hai bản dựng cùng một cây từ đầu và cùng huỷ `feed`. Với 3 bài và popup đã chuyển ra `body`, bản gốc dọn `story1, story2, story3, feed` và để sót `popup`; bản mới dọn cả năm vùng, `popup` trước. Với "Hàm dọn của bài 2 ném lỗi", bản gốc chỉ dọn `popup, story1` rồi dừng, `story3` còn trong sổ và hàm dọn của `feed` không chạy. Ô "Lần hỏi contains khi huỷ (gốc / mới)" cho thấy 10 so với 0 với 3 bài, 20.301 so với 0 với 200 bài. Ô "Vùng còn sót (gốc / mới)" và "Hàm dọn đã chạy (gốc / mới)" tóm lại kết quả.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// PageletSet (rút gọn, tên đặt lại)
const registry = {};

function removePagelet(id) {
  if (!has(id)) return;
  const p = registry[id];
  delete registry[id];          // xoá khỏi sổ trước
  p.destroy();
}

const isInside = (outer, inner) =>
  outer.contains ? outer.contains(inner) : !!(outer.compareDocumentPosition(inner) & 16);

class Pagelet {
  constructor(id) {
    this.id = id;
    this.root = null;
    this.destructors = [];
    this.addDestructor(() => Arbiter.inform('pagelet/destroy', { id: this.id, root: this.root }));
  }

  nested() {
    if (!this.root) return [];
    return Object.keys(registry)
      .filter((other) => other !== this.id)
      .map((other) => registry[other])
      .filter((p) => p.root && isInside(this.root, p.root));
  }

  destroy() {
    for (const child of this.nested()) has(child.id) && removePagelet(child.id);
    for (const fn of this.destructors) {
      const after = fn();
      after && after();          // hàm dọn có thể trả về thêm một hàm
    }
  }
}
```

Toàn bộ module chỉ có vậy: một object làm sổ, `getOrCreatePagelet`, `setRoot`, `addDestructor`, `removePagelet`.

## Bên trong: cây được suy ra từ DOM, mỗi lần huỷ

**Quan hệ cha con không được lưu.** Vùng biết gốc của mình, không biết cha hay con. Cây vùng được dựng lại lúc huỷ bằng cách hỏi DOM về từng cặp. `isInside` dùng `Node.contains` nếu có, nếu không thì `compareDocumentPosition(inner) & 16` (cờ `DOCUMENT_POSITION_CONTAINED_BY`). Nhánh dự phòng cho thấy code này có từ thời một số trình duyệt chưa có `contains` trên mọi loại nút; tôi đoán là để hỗ trợ trình duyệt cũ.

**Thứ tự.** Con huỷ trước, rồi mới tới các hàm dọn của cha. Đây là thứ tự đúng: hàm dọn của con có thể cần những thứ cha đang giữ. Bên trong một vùng, các hàm dọn chạy theo thứ tự thêm vào, nên thông báo `pagelet/destroy` (luôn là hàm đầu tiên) đi ra trước mọi hàm dọn khác của vùng đó. Ai nghe thông báo này sẽ thấy vùng "đã huỷ" trong khi các hàm dọn của nó chưa chạy.

**`has(child.id) &&`.** Vì `nested()` được tính một lần trước vòng lặp, một vùng cháu có thể nằm trong danh sách của ông, nhưng đã bị huỷ khi huỷ cha của nó. Dòng kiểm tra này tránh huỷ hai lần. Xoá khỏi sổ trước khi gọi `destroy` cũng có tác dụng tương tự với chính vùng đang huỷ.

**`after && after()`.** Giá trị trả về của hàm dọn được gọi nếu nó truthy. Điều này tiện cho kiểu "hàm dọn trả về hàm dọn", nhưng cũng nghĩa là một arrow function viết gọn như `() => list.push(x)` trả về một số và sẽ bị gọi như hàm, ném `TypeError`. Tôi gặp đúng lỗi này khi viết test cho bản mô phỏng.

**Ba hệ quả.**

| Tình huống | Bản gốc | Lý do |
| --- | --- | --- |
| Popup của bài 1 được chuyển ra `body` | `popup` còn trong sổ, hàm dọn không chạy | lúc huỷ, gốc của popup không còn nằm trong gốc bài 1 |
| Feed 200 bài | 20.301 lần hỏi `contains` | huỷ feed quét 201 vùng; mỗi bài bị huỷ lại quét những vùng còn lại |
| Hàm dọn của bài 2 ném lỗi | dừng sau `popup, story1`, `story3` sót, `feed` không được dọn | không có `try` quanh hàm dọn |

Trường hợp đầu không hiếm: menu, hộp thoại và tooltip thường được render ra cấp trang để thoát khỏi `overflow: hidden`. Nếu chúng đăng ký là vùng con, việc dọn phụ thuộc vào chỗ chúng nằm trong DOM lúc huỷ, chứ không phụ thuộc vào ai tạo ra chúng. Tôi không biết pagelet thật có bao giờ bị portal hay không; đây là cái giá của thiết kế, không phải một lỗi tôi thấy xảy ra.

## Viết lại

::: spoiler `src/lib/pageletTree.ts`: bản mô phỏng để so, và cây vùng chốt quan hệ lúc gắn
```ts /**
 * Vùng trang (pagelet) huỷ theo cây: bản viết lại ý tưởng của PageletSet (Facebook). Viết lại từ đầu.
 * Một vùng huỷ thì mọi vùng nằm trong nó huỷ theo, rồi mới chạy các hàm dọn của chính nó.
 *
 * Để test không cần DOM, "nút" là bất cứ thứ gì có `parent`; `contains(a, b)` đi ngược từ b lên.
 * Trong trình duyệt, truyền `(a, b) => a.contains(b)` và dùng phần tử DOM thật.
 */

export interface TreeNode {
  name: string;
  parent: TreeNode | null;
}

export type Contains<N> = (ancestor: N, node: N) => boolean;

export function containsByParent<N extends { parent: N | null }>(ancestor: N, node: N): boolean {
  for (let p: N | null = node; p; p = p.parent) if (p === ancestor) return true;
  return false;
}

export function node(name: string, parent: TreeNode | null = null): TreeNode {
  return { name, parent };
}

export type Destructor = () => void | (() => void);

/* ---------------- Mô phỏng bản gốc ---------------- */

interface LegacyPagelet<N> {
  id: string;
  root: N | null;
  destructors: Destructor[];
}

/**
 * Mô phỏng PageletSet: vùng con được tìm lúc huỷ bằng cách quét mọi vùng và hỏi DOM xem gốc của nó
 * có nằm trong gốc vùng này không. Hàm dọn chạy theo thứ tự thêm vào, không bắt lỗi.
 */
export class LegacyPageletSet<N> {
  private readonly all = new Map<string, LegacyPagelet<N>>();
  /** Số lần gọi `contains`, để thấy chi phí quét. */
  checks = 0;
  private readonly contains: Contains<N>;
  private readonly onDestroy: (id: string) => void;

  constructor(contains: Contains<N>, onDestroy: (id: string) => void = () => {}) {
    this.contains = contains;
    this.onDestroy = onDestroy;
  }

  getOrCreate(id: string): LegacyPagelet<N> {
    let p = this.all.get(id);
    if (!p) {
      const created: LegacyPagelet<N> = { id, root: null, destructors: [] };
      created.destructors.push(() => this.onDestroy(id));
      this.all.set(id, created);
      p = created;
    }
    return p;
  }

  setRoot(id: string, root: N | null): void {
    this.getOrCreate(id).root = root;
  }

  addDestructor(id: string, fn: Destructor): void {
    this.getOrCreate(id).destructors.push(fn);
  }

  has(id: string): boolean {
    return this.all.has(id);
  }

  ids(): string[] {
    return [...this.all.keys()];
  }

  remove(id: string): void {
    const p = this.all.get(id);
    if (!p) return;
    this.all.delete(id);
    this.destroy(p);
  }

  private destroy(p: LegacyPagelet<N>): void {
    const nested: LegacyPagelet<N>[] = [];
    if (p.root) {
      for (const other of this.all.values()) {
        if (other.id === p.id || !other.root) continue;
        this.checks++;
        if (this.contains(p.root, other.root)) nested.push(other);
      }
    }
    for (const child of nested) if (this.all.has(child.id)) this.remove(child.id);
    for (const fn of p.destructors) {
      const after = fn();
      if (after) after();
    }
  }
}

/* ---------------- Bản viết lại ---------------- */

interface Region<N> {
  id: string;
  root: N | null;
  parent: string | null;
  children: Set<string>;
  destructors: Destructor[];
}

export interface DestroyReport {
  /** Các vùng đã huỷ, theo thứ tự huỷ (con trước cha). */
  destroyed: string[];
  /** Lỗi từ hàm dọn; một hàm lỗi không chặn các hàm còn lại. */
  errors: unknown[];
}

/**
 * Quan hệ cha con được chốt khi vùng gắn gốc (hoặc khai báo tường minh), không hỏi lại DOM lúc huỷ.
 * Nhờ vậy vùng con đã bị portal ra chỗ khác vẫn được huỷ theo cha, và huỷ chỉ tốn đúng số vùng bị huỷ.
 */
export class RegionTree<N> {
  private readonly all = new Map<string, Region<N>>();
  private readonly contains: Contains<N>;
  checks = 0;

  constructor(contains: Contains<N>) {
    this.contains = contains;
  }

  /** Tạo vùng. `parent` bỏ trống thì suy ra từ gốc DOM ở `attach`. */
  create(id: string, parent: string | null = null): void {
    if (this.all.has(id)) throw new Error(`Vùng ${id} đã tồn tại`);
    if (parent !== null && !this.all.has(parent)) throw new Error(`Không có vùng cha ${parent}`);
    this.all.set(id, { id, root: null, parent, children: new Set(), destructors: [] });
    if (parent !== null) this.all.get(parent)!.children.add(id);
  }

  /**
   * Gắn gốc. Nếu vùng chưa có cha, tìm vùng có gốc gần nhất chứa gốc này và nhận làm cha.
   * Các vùng mồ côi nằm trong gốc mới cũng được nhận làm con.
   */
  attach(id: string, root: N): void {
    const r = this.get(id);
    r.root = root;
    if (r.parent === null) {
      let best: Region<N> | null = null;
      for (const other of this.all.values()) {
        if (other === r || !other.root || this.isAncestor(r.id, other.id)) continue;
        this.checks++;
        if (this.contains(other.root, root) && (!best || (best.root && this.contains(best.root, other.root)))) best = other;
      }
      if (best) this.link(best.id, r.id);
    }
    for (const other of this.all.values()) {
      if (other === r || other.parent !== null || !other.root || this.isAncestor(other.id, r.id)) continue;
      this.checks++;
      if (this.contains(root, other.root)) this.link(r.id, other.id);
    }
  }

  addDestructor(id: string, fn: Destructor): () => void {
    const list = this.get(id).destructors;
    list.push(fn);
    return () => {
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    };
  }

  has(id: string): boolean {
    return this.all.has(id);
  }

  ids(): string[] {
    return [...this.all.keys()];
  }

  parentOf(id: string): string | null {
    return this.get(id).parent;
  }

  /** Huỷ vùng và mọi vùng con cháu: con trước cha, hàm dọn chạy ngược thứ tự thêm (LIFO). */
  destroy(id: string): DestroyReport {
    const report: DestroyReport = { destroyed: [], errors: [] };
    if (!this.all.has(id)) return report;
    const r = this.all.get(id)!;
    if (r.parent !== null) this.all.get(r.parent)?.children.delete(id);
    this.destroyRec(r, report);
    return report;
  }

  private destroyRec(r: Region<N>, report: DestroyReport) {
    this.all.delete(r.id);
    for (const childId of [...r.children]) {
      const child = this.all.get(childId);
      if (child) this.destroyRec(child, report);
    }
    for (let i = r.destructors.length - 1; i >= 0; i--) {
      try {
        const after = r.destructors[i]();
        if (typeof after === 'function') after();
      } catch (err) {
        report.errors.push(err);
      }
    }
    report.destroyed.push(r.id);
  }

  private get(id: string): Region<N> {
    const r = this.all.get(id);
    if (!r) throw new Error(`Không có vùng ${id}`);
    return r;
  }

  private link(parent: string, child: string) {
    const c = this.get(child);
    if (c.parent !== null) this.all.get(c.parent)?.children.delete(child);
    c.parent = parent;
    this.get(parent).children.add(child);
  }

  /** `a` có phải tổ tiên (theo cây vùng) của `b` không. */
  private isAncestor(a: string, b: string): boolean {
    for (let p = this.all.get(b)?.parent ?? null; p !== null; p = this.all.get(p)?.parent ?? null) if (p === a) return true;
    return false;
  }
}
```
:::

## Đi qua code

**`TreeNode`, `containsByParent`, `node`** là một DOM giả tối thiểu: mỗi nút có `parent`, và `contains` đi ngược lên. Trong trình duyệt, truyền `(a, b) => a.contains(b)` và phần tử thật. Nhờ `Contains<N>` là tham số, cả bản mô phỏng lẫn bản mới chạy được trong test không có DOM.

**`LegacyPageletSet`** chép lại đúng hành vi gốc: `getOrCreate` tự thêm hàm dọn thông báo (ở đây là `onDestroy`), `remove` xoá rồi huỷ, `destroy` quét toàn sổ và đếm `checks`, hàm dọn chạy xuôi, không bắt lỗi, `if (after) after()`.

**`RegionTree.create(id, parent?)`** tạo vùng, có thể khai báo cha ngay. Khai báo tường minh là cách nên dùng khi biết: component tạo popup biết popup thuộc về mình, dù popup sẽ được render ở đâu.

**`attach(id, root)`** gắn gốc. Nếu vùng chưa có cha, tìm vùng có gốc chứa gốc này và gần nhất (không có vùng nào khác nằm giữa) để làm cha. Rồi nhận làm con những vùng mồ côi có gốc nằm trong gốc mới, cho trường hợp vùng con được gắn trước cha. Hai vòng kiểm `isAncestor` để không tạo vòng. Quan hệ được chốt ở đây và không hỏi lại DOM nữa.

**`addDestructor`** trả về hàm gỡ, để một hàm dọn đã chạy sớm (ví dụ người dùng đóng popup) có thể rút khỏi danh sách.

**`destroy(id)`** tách vùng khỏi cha, rồi `destroyRec`: xoá khỏi sổ, huỷ từng con, rồi chạy hàm dọn từ cuối về đầu, mỗi hàm trong `try`, và chỉ gọi giá trị trả về khi nó đúng là hàm. Kết quả là `{ destroyed, errors }`: danh sách vùng đã huỷ theo thứ tự con trước cha, và mọi lỗi gom lại để nơi gọi tự quyết báo hay ném.

**Chi phí.** Huỷ chỉ tốn đúng số vùng bị huỷ. Chi phí quét chuyển sang `attach` khi không khai báo cha: với 200 bài gắn lần lượt, bản mới cũng hỏi `contains` 20.301 lần lúc gắn. Khai báo cha ở `create` thì vòng tìm cha bị bỏ qua; chỉ còn vòng nhận con mồ côi, vốn chỉ xét các vùng chưa có cha.

## Tại sao không làm cách khác?

**Giữ cách hỏi DOM, nhưng hỏi lúc gắn thay vì lúc huỷ.** Đó chính là `attach` khi không có cha tường minh. Lợi thế: lúc gắn, vùng con chắc chắn nằm đúng chỗ nó được render lần đầu; về sau nó có bị chuyển đi cũng không sao.

**Hàm dọn chạy xuôi như bản gốc.** Xuôi hay ngược đều là quy ước, nhưng ngược (LIFO) khớp với cách tài nguyên được tạo: thứ tạo sau thường phụ thuộc thứ tạo trước, nên phải được gỡ trước. `using` và `DisposableStack` trong JavaScript, `defer` trong Go, destructor trong C++ đều theo LIFO.

**Ném lỗi đầu tiên ra ngoài.** Dừng ở lỗi đầu nghĩa là để rò mọi thứ phía sau. Gom lỗi và vẫn chạy hết là cách của `DisposableStack` (ném `SuppressedError` gói các lỗi lại) và `Promise.allSettled`. Ở đây trả về danh sách lỗi để nơi gọi chọn.

**WeakRef hay FinalizationRegistry.** Dọn theo garbage collector không có thời điểm xác định và không đảm bảo chạy; listener trên `window` vẫn sống tới lúc đó. Dọn phải tường minh.

## Edge case và cạm bẫy

- **Vùng được tạo trong lúc đang huỷ.** Một hàm dọn tạo vùng mới dưới vùng đang huỷ thì vùng đó không có cha (cha đã rời sổ). Bản mới ném lỗi ở `create(id, parent)` vì không còn cha; nếu không khai báo cha, vùng đó thành mồ côi.
- **Huỷ lại cùng id.** `destroy` trên id không có trong sổ trả về báo cáo rỗng, không ném. Tạo lại id vừa huỷ là hợp lệ.
- **Hàm dọn trả về giá trị.** Chỉ hàm mới được gọi. Arrow function gọn trả về số hay Promise không gây lỗi.
- **Thông báo "đã huỷ".** Nếu cần báo cho module khác như `pagelet/destroy`, thêm nó làm hàm dọn đầu tiên: với LIFO, nó chạy cuối cùng, sau khi vùng đã dọn xong. Đây là khác biệt có chủ ý so với bản gốc.
- **Gốc là `null`.** Vùng chưa gắn gốc không tham gia việc suy cha con; nó chỉ có cha nếu khai báo ở `create`.

## Dùng trong dự án

```ts
import { RegionTree } from './lib/pageletTree';

const regions = new RegionTree<Element>((a, b) => a.contains(b));

export function mountWidget(id: string, root: Element, parent?: string) {
  regions.create(id, parent ?? null);
  regions.attach(id, root);
  const onResize = () => layout(root);
  window.addEventListener('resize', onResize);
  regions.addDestructor(id, () => window.removeEventListener('resize', onResize));
}

export function unmountWidget(id: string) {
  const { destroyed, errors } = regions.destroy(id);
  if (errors.length) reportErrors(errors);
  return destroyed;
}
```

`layout` và `reportErrors` là hàm của dự án. Popup tạo từ một widget thì gọi `mountWidget(popupId, popupEl, widgetId)` với cha tường minh, dù `popupEl` nằm dưới `body`.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { LegacyPageletSet, RegionTree, containsByParent, node, type TreeNode } from './pageletTree';

function build() {
  const body = node('body');
  const feed = node('feed', body);
  const a = node('a', feed);
  const b = node('b', feed);
  const popup = node('popup', a);
  return { body, feed, a, b, popup, all: [['feed', feed], ['a', a], ['b', b], ['popup', popup]] as Array<[string, TreeNode]> };
}

describe('pageletTree', () => {
  it('popup đã chuyển ra body: bản gốc bỏ sót, bản mới vẫn huỷ', () => {
    const t = build();
    const legacy = new LegacyPageletSet<TreeNode>(containsByParent);
    const tree = new RegionTree<TreeNode>(containsByParent);
    for (const [id, root] of t.all) {
      legacy.setRoot(id, root);
      tree.create(id);
      tree.attach(id, root);
    }
    t.popup.parent = t.body;
    legacy.remove('feed');
    expect(legacy.ids()).toEqual(['popup']);
    expect(tree.destroy('feed').destroyed).toEqual(['popup', 'a', 'b', 'feed']);
    expect(tree.ids()).toEqual([]);
  });

  it('hàm dọn chạy ngược thứ tự thêm, và lỗi không chặn phần còn lại', () => {
    const tree = new RegionTree<TreeNode>(containsByParent);
    const log: string[] = [];
    tree.create('x');
    tree.addDestructor('x', () => {
      log.push('1');
    });
    tree.addDestructor('x', () => {
      throw new Error('hỏng');
    });
    tree.addDestructor('x', () => {
      log.push('3');
    });
    const r = tree.destroy('x');
    expect(log).toEqual(['3', '1']);
    expect(r.errors).toHaveLength(1);
  });

  it('bản gốc dừng ở hàm dọn lỗi đầu tiên', () => {
    const legacy = new LegacyPageletSet<TreeNode>(containsByParent);
    const log: string[] = [];
    legacy.addDestructor('x', () => {
      throw new Error('hỏng');
    });
    legacy.addDestructor('x', () => {
      log.push('sau');
    });
    expect(() => legacy.remove('x')).toThrow('hỏng');
    expect(log).toEqual([]);
  });

  it('con gắn trước cha vẫn được nhận làm con', () => {
    const t = build();
    const tree = new RegionTree<TreeNode>(containsByParent);
    tree.create('a');
    tree.attach('a', t.a);
    tree.create('feed');
    tree.attach('feed', t.feed);
    expect(tree.parentOf('a')).toBe('feed');
  });

  it('cha tường minh không cần hỏi DOM', () => {
    const t = build();
    const tree = new RegionTree<TreeNode>(containsByParent);
    tree.create('feed');
    tree.attach('feed', t.feed);
    tree.create('menu', 'feed');
    tree.attach('menu', node('menu', t.body));
    expect(tree.destroy('feed').destroyed).toEqual(['menu', 'feed']);
  });
});
```
:::

## So với thư viện và chuẩn web

- **React** giữ cây component riêng với cây DOM: portal vẫn là con của component tạo ra nó, nên unmount cha thì cleanup của portal chạy, đúng điều bản gốc thiếu. Thứ tự cleanup giữa cha và con khi unmount do React quyết định, nên đừng để cleanup của con phụ thuộc vào việc cha còn sống.
- **`DisposableStack` và `using`** (Explicit Resource Management) gỡ tài nguyên theo LIFO và gom lỗi vào `SuppressedError`, giống `destroyRec` ở trên.
- **`AbortController`** là cách gọn để gom nhiều listener vào một vùng: truyền `signal` cho mọi `addEventListener` và `abort()` khi huỷ. Có thể dùng một controller cho mỗi vùng, và cho controller con nghe `abort` của cha.
- **Effect scope của Vue** (`effectScope`) lồng nhau và dừng scope cha thì dừng mọi scope con, tức là một cây vùng có sẵn.
- Trong series: [Dispose cho đúng, sáu lỗi dọn dẹp kinh điển](/blogs/facebook-dispose-leak-bugs), [Chạy hàm khi đủ nhiều sự kiện](/blogs/facebook-callback-dependency-arbiter), [Chờ một phần tử được gắn vào trang](/blogs/facebook-on-attached-to-dom).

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

- **#314 Huỷ vùng trang kéo theo vùng bên trong** (bài này)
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




