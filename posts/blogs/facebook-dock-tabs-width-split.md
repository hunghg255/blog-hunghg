---
title: 'Học từ Facebook #206: Chia bề rộng dock chat cho tab thường và tab ghim, nút chỉ được lớn lên và không đo khi toàn màn hình'
description: 'Thanh dock ở đáy facebook.com chứa các tab chat nhỏ, một nhóm cuộc trò chuyện ghim và vài nút cố định. DockTabsViewportCalculator tính bề rộng còn trống một lần, nhớ bề rộng lớn nhất từng thấy của một nút để dock không nhảy, hoãn mọi phép đo khi đang toàn màn hình, rồi chia chỗ cho hai nhóm tab theo một chuỗi luật ưu tiên. Bài này đọc nó và hai file hằng số đi kèm, rồi viết lại thành hàm thuần cộng một lớp nhỏ.'
date: '2026-12-15T10:00'
series: facebook
seriesOrder: 206
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-dock-tabs-width-split.png
tags: ['facebook', 'layout', 'chat', 'resize', 'javascript']
---

Ở bản facebook.com cũ (trước Comet), góc dưới bên phải màn hình là một thanh "dock": nút mở danh sách bạn bè, vài nút khác, các tab chat nhỏ xếp hàng ngang, và từ một thời điểm nào đó có thêm một nhóm "cuộc trò chuyện ghim" với một tab mở to cùng một nút chọn. Cửa sổ hẹp lại thì phải có thứ bị ẩn. Câu hỏi là ẩn cái gì, và ai quyết định.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), quyết định đó nằm ở `DockTabsViewportCalculator`, cùng hai file hằng số `DockTabsViewportFantaTabUtils` (tab chat, tên nội bộ là "Fanta") và `DockTabsViewportPinnedConversationTabUtils` (tab ghim). Lớp này không vẽ gì, không biết có bao nhiêu tab sẽ hiện. Nó chỉ tính "nhóm tab chat được bao nhiêu điểm ảnh, nhóm tab ghim được bao nhiêu", rồi báo cho hai nhóm qua callback. Mỗi nhóm tự quyết định vẽ bao nhiêu tab trong phần của mình.

> [!TIP]
> **Tóm tắt**
> - Bề rộng tổng = bề rộng cửa sổ không tính thanh cuộn, trừ phần bị thanh cố định hai bên chiếm, lề 50, nút danh sách bạn bè, các nút còn lại, khoảng 35. Không bao giờ âm.
> - Bề rộng "các nút còn lại" được lấy theo giá trị lớn nhất từng đo được, không bao giờ giảm. Dock không nở ra rồi co lại khi một nút đổi cỡ.
> - Đang toàn màn hình (ví dụ xem video) thì không đo. Chỉ ghi "cần tính lại", và tính ở lượt sau khi thoát.
> - Chia: không có tab ghim → chat lấy hết. Không có tab chat → ghim lấy hết. Không đủ chỗ cho tab chat đầu tiên, hoặc phần còn lại không đủ cho tab ghim đầu tiên → chat lấy hết. Còn lại: ghim lấy vừa đủ một tab mở to cộng nút chọn, chat lấy phần còn lại.
> - Hằng số: tab chat 284 + 9 khoảng cách; tab ghim mở to 496 + 9 + 2, thu nhỏ 210 + 9 + 2; nút chọn 52.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/dock-width" title="Demo dock-width" loading="lazy" style="height: 620px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/dock-width" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/dockWidth.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/dockWidth.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Kéo thanh "Cửa sổ" từ rộng xuống hẹp với 3 tab chat và 1 tab ghim. Lúc đầu tab ghim có phần riêng (559 điểm ảnh, vẽ ở tỉ lệ 1/2), chat lấy phần còn lại. Hẹp tới một ngưỡng thì tab ghim mất phần, chat lấy hết: tab chat được ưu tiên. Kéo "Nút nhân viên" lên 150 rồi xuống 0: dock co lại khi nút lớn lên, nhưng không nở ra khi nút nhỏ lại. Bật "Đang toàn màn hình" rồi kéo cửa sổ: số liệu đứng yên; tắt đi thì chúng được tính lại một lần.

## Facebook làm thế nào?

### Bề rộng tổng

```js
// DockTabsViewportCalculator (rút gọn, đổi tên)
var MARGIN = 50, GAP = 35;

measureNubs() {
  var dock = this.dockEl;
  if (!dock) return { buddyListNubWidth: 0, employeeNubsWidth: 0 };
  var total = width(dock);
  var buddy = width(DOM.find(dock, '._56ox'));
  var other1 = width(DOM.scry(dock, '._56oy')[0]);
  var other2 = width(DOM.scry(dock, '._ph1')[0]);
  return { buddyListNubWidth: buddy, employeeNubsWidth: Math.max(total - buddy - other1 - other2, 0) };
}

calcTotal() {
  var w = getViewportDimensions.withoutScrollbars().width;
  w -= ViewportBounds.getLeft() + ViewportBounds.getRight();
  w -= MARGIN;
  var nubs = this.measureNubs();
  w -= nubs.buddyListNubWidth;
  this.maxEmployee = Math.max(this.maxEmployee, nubs.employeeNubsWidth);
  w -= this.maxEmployee;
  w -= GAP;
  return Math.max(w, 0);
}
```

"Nút của nhân viên" là phần còn lại của dock sau khi trừ nút danh sách bạn bè và hai phần tử khác. Tên gọi cho thấy nó dành cho tài khoản nhân viên Facebook (nút công cụ nội bộ); với người dùng thường nó thường là 0. `ViewportBounds` là sổ ghi các thanh cố định ở mép màn hình, đã đọc trong [#176](/blogs/facebook-viewport-bounds-scroll).

### Khi nào tính lại

```js
// (rút gọn)
subscribe() {
  var recalc = this.onResize.bind(this);
  this.subs.addSubscriptions(
    Event.listen(window, 'resize', recalc),
    Dock.subscribe('resize', recalc),
    Arbiter.subscribeOnce('sidebar/initialized', recalc, 'new'),
    FullScreen.subscribe('changed', () => {
      if (FullScreen.isFullScreen()) { this.inFullScreen = true; this.needsRecalc = false; }
      else {
        this.inFullScreen = false;
        if (this.needsRecalc) { setImmediate(() => recalc()); this.needsRecalc = false; }
      }
    }),
  );
}

onResize() {
  if (FullScreen.isFullScreen() || this.inFullScreen) { this.needsRecalc = true; return; }
  this.forceRecalculateFBDockWidth();
}
```

Ngoài các sự kiện này còn ba hàm gọi tay: `forceRecalculateFBDockWidth` (đo lại cả cửa sổ rồi chia), `forceRecalculateChatTabs` và `forceRecalculatePinnedConvoTabs` (chỉ chia lại, khi số tab đổi). Lớp được tạo một lần cho mỗi trang và cất trong `DataStore` của phần tử `pagelet_dock`.

### Chia cho hai nhóm

```js
// (rút gọn)
split() {
  var total = this.total;
  var allChat = { chat: total, pinned: 0 }, allPinned = { chat: 0, pinned: total };
  var chatTabs = numChatTabs(), pinnedState = pinnedStateFromCallbacks(), pinnedTabs = numPinned(pinnedState);
  if (!pinnedState || pinnedTabs === 0) return allChat;
  else if (chatTabs === 0) return allPinned;
  var minChat = minRequiredWidthForFirstChatTab();   // 284 + 9 + 1
  if (total <= minChat) return allChat;
  var minPinned = minRequiredWidthForFirstConvoTab(); // (496 + 9 + 2) + 52
  if (total - minChat < minPinned) return allChat;
  return { chat: Math.max(minChat, total - minPinned), pinned: minPinned };
}
```

Hai file hằng số chỉ có vài dòng. Tab chat rộng 284, cách nhau 9, nên số tab vừa với bề rộng `w` là `Math.floor(w / 293)`, và tab đầu cần `293 + 1`. Tab ghim có hai cỡ: mở to 496 và thu nhỏ 210, mỗi cỡ cộng 9 khoảng cách và 2 viền. Tab ghim đầu tiên cần cỡ mở to cộng nút chọn rộng 52.

## Bên trong: ba quyết định nhỏ

**Một nơi đo, nhiều nơi vẽ.** Nhóm tab chat và nhóm tab ghim là hai phần code khác nhau, có thể của hai đội. Nếu mỗi nhóm tự đo "còn bao nhiêu chỗ", chúng sẽ cùng nhìn thấy cùng một khoảng trống và cùng lấp nó. Tách phép đo và phép chia ra một lớp riêng biến chuyện tranh chỗ thành một hàm có luật rõ ràng, và mỗi nhóm chỉ cần trả lời câu "với chừng này điểm ảnh thì tôi vẽ gì".

**Nút chỉ được lớn lên.** `this.maxEmployee = Math.max(this.maxEmployee, …)` làm phần dành cho các nút còn lại không bao giờ co. Tôi đoán lý do là các nút này đổi cỡ theo trạng thái (có số đếm, mở rộng khi rê chuột), và nếu dock đo lại theo cỡ hiện tại thì tab chat sẽ xuất hiện rồi biến mất theo từng lần nút đổi cỡ. Đổi lại, nếu nút từng rất rộng một lần thì chỗ đó bị giữ cho tới khi tải lại trang.

**Toàn màn hình thì không đo.** Khi một video vào toàn màn hình, cửa sổ vẫn bắn `resize`, nhưng kích thước lúc đó là của màn hình, còn dock bị che. Đo lúc đó vừa vô ích vừa có thể cho số sai (thanh cuộn, `ViewportBounds` thay đổi). Lớp này chỉ bật cờ "cần tính lại", và sau khi thoát thì chờ tới lượt sau (`setImmediate`) mới đo, vì ngay lúc sự kiện thoát toàn màn hình bắn ra, bố cục có thể chưa trở lại như cũ (đây là suy luận từ việc tác giả cố ý hoãn một lượt).

## Viết lại

::: spoiler `src/lib/dockWidth.ts`: bề rộng dock và phép chia hai nhóm tab

```ts /**
 * Viết lại ý tưởng của `DockTabsViewportCalculator` + hai file tiện ích đi kèm (facebook.com): thanh
 * dock ở đáy màn hình chứa các tab chat nhỏ và một nhóm "cuộc trò chuyện ghim". Bề rộng còn trống được
 * tính một lần rồi chia cho hai nhóm theo luật ưu tiên:
 * - bề rộng tổng = bề rộng cửa sổ (không tính thanh cuộn) − phần bị thanh cố định hai bên chiếm − lề 50
 *   − nút danh sách bạn bè − nút của nhân viên − khoảng 35; không bao giờ âm;
 * - bề rộng nút nhân viên chỉ tăng, không giảm (lấy max từ trước tới giờ), để dock không nhảy qua lại
 *   khi nút đó co giãn;
 * - không có tab ghim → chat lấy hết; không có tab chat → ghim lấy hết; không đủ chỗ cho tab chat đầu
 *   tiên, hoặc phần còn lại không đủ cho tab ghim đầu tiên → chat lấy hết; còn lại thì ghim lấy vừa đủ
 *   một tab ghim mở to cộng nút chọn, chat lấy phần còn lại;
 * - đang toàn màn hình thì không tính (phép đo lúc đó vô nghĩa), chỉ nhớ là "cần tính lại", và tính
 *   ở lượt sau khi thoát toàn màn hình.
 * Khác bản gốc: không đọc DOM (phép đo được truyền vào), không dùng Arbiter/DataStore; phần
 * `Math.max` thừa ở bước chia được bỏ (điều kiện phía trên đã bảo đảm nó không đổi kết quả).
 */

export const DOCK_MARGIN = 50;
export const DOCK_GAP = 35;

/** tab chat: rộng 284, cách nhau 9 */
export const CHAT_TAB_WIDTH = 284;
export const TAB_SPACING = 9;
export const CHAT_TAB_SLOT = CHAT_TAB_WIDTH + TAB_SPACING;
export const MIN_FIRST_CHAT = CHAT_TAB_SLOT + 1;

/** tab ghim: mở to 496, thu nhỏ 210, cộng khoảng cách 9 và viền 2; nút chọn rộng 52 */
export const PINNED_RAISED = 496 + TAB_SPACING + 2;
export const PINNED_LOWERED = 210 + TAB_SPACING + 2;
export const PINNED_SELECTOR = 52;
export const MIN_FIRST_PINNED = PINNED_RAISED + PINNED_SELECTOR;

export interface DockMetrics {
  /** bề rộng cửa sổ không tính thanh cuộn */
  viewportWidth: number;
  /** phần bị thanh cố định trái/phải chiếm */
  boundsLeft: number;
  boundsRight: number;
  /** nút danh sách bạn bè ở góc dock */
  buddyNubWidth: number;
  /** các nút khác trong dock (bản gốc gọi là nút của nhân viên) */
  employeeNubWidth: number;
}

export interface DockSplit {
  chat: number;
  pinned: number;
}

export function totalDockWidth(m: DockMetrics, maxEmployeeNub: number): number {
  const w = m.viewportWidth - (m.boundsLeft + m.boundsRight) - DOCK_MARGIN - m.buddyNubWidth - maxEmployeeNub - DOCK_GAP;
  return Math.max(w, 0);
}

export function splitDockWidth(total: number, chatTabs: number, pinnedTabs: number): DockSplit {
  const allChat = { chat: total, pinned: 0 };
  if (pinnedTabs === 0) return allChat;
  if (chatTabs === 0) return { chat: 0, pinned: total };
  if (total <= MIN_FIRST_CHAT) return allChat;
  if (total - MIN_FIRST_CHAT < MIN_FIRST_PINNED) return allChat;
  return { chat: total - MIN_FIRST_PINNED, pinned: MIN_FIRST_PINNED };
}

/** số tab chat vừa với một bề rộng */
export function chatTabsThatFit(width: number): number {
  return Math.max(0, Math.floor(width / CHAT_TAB_SLOT));
}

export interface DockViewportOptions {
  measure: () => DockMetrics;
  onChange: (split: DockSplit, total: number) => void;
  /** chạy ở lượt sau; mặc định setTimeout 0 (bản gốc dùng setImmediate) */
  defer?: (fn: () => void) => void;
}

export class DockViewport {
  private total = 0;
  private maxEmployee = 0;
  private chatTabs = 0;
  private pinnedTabs = 0;
  private fullScreen = false;
  private dirty = false;
  private readonly defer: (fn: () => void) => void;
  private readonly opts: DockViewportOptions;

  constructor(opts: DockViewportOptions) {
    this.opts = opts;
    this.defer = opts.defer ?? ((fn) => void setTimeout(fn, 0));
    this.recalcTotal();
  }

  /** gọi khi cửa sổ đổi kích thước, dock đổi kích thước, hoặc sidebar vừa khởi tạo */
  resize(): void {
    if (this.fullScreen) {
      this.dirty = true;
      return;
    }
    this.recalcTotal();
    this.emit();
  }

  setFullScreen(on: boolean): void {
    this.fullScreen = on;
    if (on) {
      this.dirty = false;
      return;
    }
    if (this.dirty) {
      this.dirty = false;
      this.defer(() => this.resize());
    }
  }

  /** số tab đổi thì chỉ chia lại, không đo lại cửa sổ */
  setTabs(chatTabs: number, pinnedTabs: number): void {
    this.chatTabs = chatTabs;
    this.pinnedTabs = pinnedTabs;
    this.emit();
  }

  get totalWidth(): number {
    return this.total;
  }

  get split(): DockSplit {
    return splitDockWidth(this.total, this.chatTabs, this.pinnedTabs);
  }

  private recalcTotal(): void {
    const m = this.opts.measure();
    this.maxEmployee = Math.max(this.maxEmployee, m.employeeNubWidth);
    this.total = totalDockWidth(m, this.maxEmployee);
  }

  private emit(): void {
    this.opts.onChange(this.split, this.total);
  }
}
```

:::

## Đi qua code

- **`totalDockWidth(m, maxEmployeeNub)`** là phép trừ của bản gốc, nhận số đo thay vì đọc DOM. Ai gọi thì tự đo (bằng `getBoundingClientRect`, `ResizeObserver`, hay bất cứ cách nào).
- **`splitDockWidth(total, chatTabs, pinnedTabs)`** giữ đúng thứ tự luật của bản gốc. Ở luật cuối, bản gốc viết `Math.max(minChat, total - minPinned)`. Tới được dòng đó thì đã biết `total - minChat >= minPinned`, tức `total - minPinned >= minChat`, nên `Math.max` không bao giờ đổi kết quả và bản viết lại bỏ nó. Hệ quả: tổng hai phần luôn đúng bằng `total`.
- **`DockViewport`** giữ trạng thái: bề rộng tổng đã tính, giá trị lớn nhất của nút, số tab, cờ toàn màn hình và cờ "cần tính lại". `resize()` thay cho cả ba nguồn sự kiện của bản gốc (cửa sổ, dock, sidebar). `setTabs()` chỉ chia lại, không đo.
- **`defer`** thay cho `setImmediate`, mặc định là `setTimeout(fn, 0)`. Test truyền một hàng đợi tay vào để kiểm soát thời điểm.

## Tại sao không làm cách khác?

**Flexbox với `flex-shrink` và `overflow: hidden`.** CSS chia được chỗ, nhưng không quyết định được "tab ghim mất hẳn phần của mình khi không đủ cho một tab mở to". Flex sẽ bóp tab ghim nhỏ dần, trong khi một tab ghim 300 điểm ảnh thì không dùng được. Luật ở đây là luật bậc thang (có hoặc không), CSS thuần không diễn tả được, trừ khi dùng container query cho từng ngưỡng.

**Mỗi nhóm tự dùng `ResizeObserver` trên khung của mình.** Đo được chính xác phần đang có, nhưng phần đang có lại phụ thuộc vào nhóm kia đã lấy bao nhiêu. Hai nhóm cùng phản ứng với nhau dễ thành vòng lặp đo, vẽ, đo lại. Một nơi chia một lần thì không có vòng đó.

**Công thức theo bề rộng cửa sổ như Messenger.** [#97](/blogs/facebook-chat-tab-policy) đọc cách Messenger web tính số tab từ `window.innerWidth` bằng một công thức cố định. Cách đó ổn định và dễ đoán, nhưng không biết dock thật đang có những nút gì. facebook.com cũ đo nút thật, vì dock của nó có nhiều thứ thay đổi theo tài khoản (nút nhân viên, sidebar).

## Edge case và cạm bẫy

- **Giữ mãi giá trị lớn nhất.** Nút nhân viên rộng 200 một lần thì dock mất 200 điểm ảnh cho tới khi tải lại trang. Muốn khắc phục thì có thể đặt lại giá trị lớn nhất khi cửa sổ đổi cỡ đáng kể, hoặc cho nó giảm chậm. Bản viết lại giữ hành vi gốc.
- **Không có callback tab ghim nghĩa là không có tab ghim.** Bản gốc coi `pinnedState == null` như 0 tab ghim. Nếu nhóm tab ghim đăng ký callback muộn, những lần chia trước đó cho chat hết chỗ; nhóm ghim phải gọi `forceRecalculatePinnedConvoTabs` sau khi đăng ký.
- **Ngưỡng `<=` và `<`.** Tab chat đầu cần `total > 294`; tab ghim cần `total - 294 >= 559`. Tổng 853 là điểm đầu tiên có cả hai. Hai phép so khác nhau (`<=` một chỗ, `<` chỗ kia), nên test ở đúng các biên.
- **Không có gì cho tab ghim thu nhỏ.** Hằng số cỡ thu nhỏ (221) có trong file tiện ích nhưng phép chia không dùng tới. Phần dành cho ghim luôn là một tab mở to cộng nút chọn; tôi đoán các tab ghim còn lại được vào nút chọn, giống "Xem thêm" ở [#14](/blogs/facebook-priority-tabs-sticky-header).
- **`setImmediate` không có sẵn trong trình duyệt.** facebook.com có polyfill riêng. Bản viết lại dùng `setTimeout(0)`.

## Dùng trong dự án

```ts
import { DockViewport, chatTabsThatFit } from './dockWidth';

const dockEl = document.querySelector('#dock')!;
const dock = new DockViewport({
  measure: () => ({
    viewportWidth: document.documentElement.clientWidth,
    boundsLeft: 0,
    boundsRight: sidebarOpen ? 240 : 0,
    buddyNubWidth: dockEl.querySelector('.buddy')!.getBoundingClientRect().width,
    employeeNubWidth: dockEl.querySelector('.tools')?.getBoundingClientRect().width ?? 0,
  }),
  onChange: (split) => {
    renderChatTabs(chatTabsThatFit(split.chat));
    renderPinned(split.pinned > 0);
  },
});

window.addEventListener('resize', () => dock.resize());
document.addEventListener('fullscreenchange', () => dock.setFullScreen(document.fullscreenElement != null));
store.subscribe(() => dock.setTabs(store.chatTabs.length, store.pinned.length));
```

Hợp với mọi thanh có nhiều nhóm phần tử tranh chỗ theo luật ưu tiên: thanh công cụ của trình soạn thảo (nhóm định dạng được ưu tiên hơn nhóm chèn), thanh tab của IDE (tab đang mở và tab ghim), thanh điều hướng có phần "Xem thêm".

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { describe, expect, it } from 'vitest';
import { DockViewport, MIN_FIRST_CHAT, MIN_FIRST_PINNED, chatTabsThatFit, splitDockWidth, totalDockWidth, type DockMetrics } from './dockWidth';

const base: DockMetrics = { viewportWidth: 1400, boundsLeft: 0, boundsRight: 0, buddyNubWidth: 200, employeeNubWidth: 40 };

describe('dockWidth', () => {
  it('trừ lề, các nút và khoảng cách, không âm', () => {
    expect(totalDockWidth(base, 40)).toBe(1400 - 50 - 200 - 40 - 35);
    expect(totalDockWidth({ ...base, viewportWidth: 100 }, 40)).toBe(0);
  });

  it('chia theo chuỗi luật, đúng ở các biên', () => {
    expect(splitDockWidth(1000, 3, 0)).toEqual({ chat: 1000, pinned: 0 });
    expect(splitDockWidth(1000, 0, 2)).toEqual({ chat: 0, pinned: 1000 });
    expect(splitDockWidth(MIN_FIRST_CHAT, 1, 1)).toEqual({ chat: MIN_FIRST_CHAT, pinned: 0 });
    expect(splitDockWidth(MIN_FIRST_CHAT + MIN_FIRST_PINNED - 1, 1, 1).pinned).toBe(0);
    expect(splitDockWidth(MIN_FIRST_CHAT + MIN_FIRST_PINNED, 1, 1)).toEqual({ chat: MIN_FIRST_CHAT, pinned: MIN_FIRST_PINNED });
    expect(chatTabsThatFit(586)).toBe(2);
  });

  it('nút chỉ được lớn lên', () => {
    let m = { ...base };
    const dock = new DockViewport({ measure: () => m, onChange: () => {} });
    m = { ...base, employeeNubWidth: 10 };
    dock.resize();
    expect(dock.totalWidth).toBe(totalDockWidth(base, 40));
  });

  it('toàn màn hình: không đo, thoát thì đo ở lượt sau', () => {
    let m = { ...base };
    const later: (() => void)[] = [];
    const dock = new DockViewport({ measure: () => m, onChange: () => {}, defer: (f) => later.push(f) });
    const before = dock.totalWidth;
    dock.setFullScreen(true);
    m = { ...base, viewportWidth: 1000 };
    dock.resize();
    expect(dock.totalWidth).toBe(before);
    dock.setFullScreen(false);
    expect(later).toHaveLength(1);
    later[0]();
    expect(dock.totalWidth).toBe(totalDockWidth(m, 40));
  });
});
```

:::

## So với thư viện và chuẩn web

- **Container query (`@container`).** Cho phép đổi bố cục theo bề rộng của khung chứa, theo từng ngưỡng. Diễn tả được "dưới 853 điểm ảnh thì ẩn nhóm ghim" nếu ngưỡng cố định, nhưng không diễn tả được ngưỡng phụ thuộc số nút đo được lúc chạy.
- **`ResizeObserver`.** Cách hiện đại để biết khi dock hay nút đổi cỡ, thay cho việc nghe sự kiện `resize` của dock. Phần nhận số đo trong bản viết lại để ngỏ cho việc này.
- **Fullscreen API.** `document.fullscreenElement` và sự kiện `fullscreenchange` thay cho module `FullScreen` riêng của Facebook.
- Trong series: [#97 bao nhiêu tab chat là vừa](/blogs/facebook-chat-tab-policy), [#180 cắt danh sách cho vừa màn hình](/blogs/facebook-fit-lists-to-height), [#14 tab "Xem thêm"](/blogs/facebook-priority-tabs-sticky-header), [#176 sổ ghi thanh cố định](/blogs/facebook-viewport-bounds-scroll).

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

- **#206 Chia bề rộng dock chat** (bài này)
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




