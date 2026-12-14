---
title: 'Học từ Facebook #310: Menu mở khi rê chuột mà nút mở vẫn bấm được: nuốt mọi click trong 250ms sau lần rê vào, và cái giá là khe 8px đóng menu, cú chọn nhanh bị bỏ qua'
description: 'PopoverMenuShowOnHover là một behavior nhỏ của Facebook: rê chuột vào nút thì mở menu, rời ra ngoài cả nút lẫn menu thì đóng, và click tới trong 250ms sau lần rê vào thì bị nuốt, để cú bấm vừa theo sau cú rê không đóng ngay menu vừa mở. Bài này đọc cơ chế đó, vì sao nó tình cờ cũng làm đúng cho màn hình cảm ứng, và hai cái giá: không có độ trễ khi rời nên khe giữa nút và menu đóng menu, và listener gắn cả lên menu nên chọn mục quá nhanh bị bỏ qua. Bản viết lại là máy trạng thái có đồng hồ tiêm vào, độ trễ đóng, và bỏ qua rê chuột giả từ cú chạm.'
date: '2026-12-24T21:20'
series: facebook
seriesOrder: 310
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-hover-menu-click-guard.png
tags: ['facebook', 'menu', 'hover', 'pointer-events', 'ux']
---

Nút "⋯" ở góc một bài viết mở menu khi bấm. Một số menu của Facebook còn mở khi chỉ rê chuột vào nút. Ghép hai cách mở trên cùng một nút có một vấn đề quen thuộc: người dùng rê chuột tới nút, menu mở ra vì rê, rồi tay họ bấm luôn như thói quen. Cú bấm đó là "bật tắt", nên menu vừa mở lại đóng.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), behavior `PopoverMenuShowOnHover` giải bằng một hằng số: 250ms. Click tới trong khoảng đó sau lần rê vào gần nhất thì bị chặn (`event.stop()`). Module chưa tới 50 dòng, nhưng cách nó gắn listener quyết định cả cái được lẫn cái mất.

> [!TIP]
> **Tóm tắt**
> - Gắn ba listener (`mouseenter`, `mouseleave`, `click`) lên nút mở, và gắn thêm đúng ba listener đó lên menu ngay khi menu được tạo.
> - `mouseenter`: ghi lại thời điểm, mở menu. `click`: nếu chưa đủ 250ms kể từ lần rê vào gần nhất thì chặn sự kiện. `mouseleave`: nếu `relatedTarget` không nằm trong menu hay nút thì đóng ngay.
> - Trên màn hình cảm ứng, một cú chạm sinh `mouseenter` giả rồi `click` gần như liền nhau, nên quy tắc 250ms cũng làm cú chạm mở menu thay vì mở rồi đóng. Tôi đoán đó là tác dụng phụ có ích, không phải mục đích chính.
> - Cái giá: rời nút là đóng ngay, không có độ trễ, nên đi chuột qua khe giữa nút và menu là mất menu. Và listener trên menu cũng ghi thời điểm, nên bấm một mục trong vòng 250ms sau khi chuột vào menu thì bị nuốt.
> - Bản viết lại: máy trạng thái không đụng DOM, đồng hồ tiêm vào, độ trễ đóng 150ms, chỉ chặn click lên nút mở, và bỏ qua "rê vào" có `pointerType` là touch.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/hover-menu-click-guard" title="Demo Menu mở khi rê chuột, nuốt click 250ms" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/hover-menu-click-guard" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/hoverMenu.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/hoverMenu.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Chọn "Bản gốc", rê chuột vào nút "⋯ Tuỳ chọn" rồi bấm ngay: log ghi "Nuốt click vào nút, mới …ms sau lần rê vào" và menu vẫn mở. Đi chuột chậm xuống menu: menu biến mất khi chuột ở khe giữa, ô "Lần đóng do rời chuột" tăng. Đổi sang "Bản mới" và làm lại: khe không còn đóng menu. Ba nút kịch bản chạy cùng một chuỗi thao tác trên cả hai bản với đồng hồ giả. "Đi qua khe 8px giữa nút và menu" cho thấy bản gốc đóng menu, bản mới chọn được mục. "Vào menu rồi chọn ngay sau 180ms" cho thấy bản gốc nuốt cú chọn. "Chạm màn hình (touch)" cho thấy cả hai bản kết thúc với menu đang mở, theo hai đường khác nhau.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// PopoverMenuShowOnHover (rút gọn, tên đặt lại)
const CLICK_GUARD_MS = 250;

class ShowOnHover {
  constructor(popoverMenu) { this.pm = popoverMenu; this.listeners = []; }

  enable() {
    this.attach(this.pm.getTriggerElem());
    this.sub = this.pm.subscribe('setMenu', () => this.attach(this.pm.getPopover().getLayer().getRoot()));
  }

  attach(el) {
    this.listeners.push(
      Event.listen(el, 'mouseleave', (e) => {
        const menu = this.pm.getMenu();
        if (!menu || DOM.contains(menu.getRoot(), e.relatedTarget)
                  || DOM.contains(this.pm.getTriggerElem(), e.relatedTarget)) return;
        this.pm.getPopover().hideLayer(e);
      }),
      Event.listen(el, 'mouseenter', () => {
        this.lastHover = Date.now();
        this.pm.getPopover().showLayer();
      }),
      Event.listen(el, 'click', (e) => {
        if (Date.now() < this.lastHover + CLICK_GUARD_MS) e.stop();
      }),
    );
  }

  disable() {
    this.lastHover = null;
    while (this.listeners.length) this.listeners.pop().remove();
    this.sub?.unsubscribe();
  }
}
```

Đây là một "behavior" theo kiểu cũ của Facebook: một lớp nhận đối tượng chủ (ở đây là `PopoverMenu`), có `enable` và `disable`, và được bật bằng cấu hình thay vì kế thừa. Popover vốn đã mở và đóng bằng click; behavior này chỉ thêm đường mở bằng rê chuột và một cái chốt để hai đường không đá nhau.

## Bên trong: một mốc thời gian, hai vùng

**Chặn click, không chặn mở.** `e.stop()` của Facebook gọi cả `stopPropagation` và `preventDefault`. Listener này gắn trực tiếp lên nút, trong khi popover nghe click để bật tắt. Tôi đoán listener bật tắt của popover nằm ở tầng ngoài hơn (gắn qua ủy quyền sự kiện) hoặc được gắn sau, nên chặn lan truyền ở nút là đủ để popover không thấy cú click. Kết quả: rê vào rồi bấm trong 250ms, menu mở vì rê và không bị đóng vì bấm.

**Vì sao 250ms.** Thời gian từ lúc chuột tới nút đến lúc ngón tay bấm, với người dùng nhắm thẳng vào nút để bấm, thường ngắn hơn khoảng đó. Người dùng rê vào, đọc menu, rồi mới quyết định bấm nút lần nữa để đóng thì đã quá 250ms, và cú bấm đó đóng menu như bình thường.

**Cú chạm.** Trên điện thoại, một cú chạm lên phần tử sinh ra chuỗi sự kiện chuột giả để tương thích với trang chỉ biết chuột: `mouseover`, `mouseenter`, `mousemove`, `mousedown`, `mouseup`, rồi `click`, gần như cùng lúc. `mouseenter` mở menu và ghi mốc, `click` tới sau vài mili giây và bị nuốt. Nếu không có chốt, cú chạm sẽ mở rồi đóng menu trong một nhịp. Quy tắc 250ms vì vậy cũng là thứ làm menu dùng được trên cảm ứng, dù code không hề nhắc tới cảm ứng.

**`relatedTarget` cho `mouseleave`.** Khi chuột rời nút, `relatedTarget` là phần tử chuột đi vào. Nếu đó là menu (hoặc thứ bên trong menu), không đóng. Cách này đúng khi menu dính sát nút. Nhưng nếu giữa nút và menu có một khoảng trống (mũi tên, viền, padding của lớp phủ), chuột đi qua khoảng đó trước, `relatedTarget` là `body` hay phần tử phía sau, và menu đóng ngay. Không có độ trễ nào để chuột kịp tới menu.

**Listener trên menu.** `attach` được gọi cho cả nút và gốc menu, nên `mouseenter` lên menu cũng ghi lại mốc thời gian, và click lên một mục trong menu cũng bị kiểm 250ms. Người dùng quen tay rê xuống và bấm "Lưu bài viết" trong vòng 250ms thì cú bấm bị chặn, không có phản hồi gì. Tôi đoán việc gắn lên menu là để nghe `mouseleave` của menu (rời menu ra ngoài thì đóng), và hai listener kia đi kèm vì dùng chung một hàm `attach`.

## Viết lại

::: spoiler `src/lib/hoverMenu.ts`: máy trạng thái menu mở khi rê chuột, có chốt click, độ trễ đóng và đồng hồ giả
```ts /**
 * Menu mở khi rê chuột, nhưng nút mở vẫn bấm được: bản viết lại ý tưởng của
 * PopoverMenuShowOnHover (Facebook). Viết lại từ đầu.
 * Lõi là một máy trạng thái không đụng DOM, nhận đồng hồ và bộ hẹn giờ từ ngoài để test được.
 */

export type Zone = 'trigger' | 'menu';
export type PointerKind = 'mouse' | 'touch' | 'pen';

export interface HoverMenuOptions {
  /** Click tới trong khoảng này sau lần rê vào thì bị nuốt. Bản gốc: 250ms. */
  clickGuardMs?: number;
  /** Chờ bao lâu sau khi rời mới đóng, để chuột kịp đi qua khe giữa nút và menu. Bản gốc: 0. */
  closeDelayMs?: number;
  /** Có nuốt cả click trong menu không. Bản gốc: có (listener gắn lên cả menu). */
  guardMenuClicks?: boolean;
  /** Bỏ qua "rê vào" giả do chạm màn hình, để cú chạm đi đường click bình thường. Bản gốc: không phân biệt. */
  ignoreTouchHover?: boolean;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
}

export type MenuEvent =
  | { type: 'open'; by: 'hover' | 'click' }
  | { type: 'close'; by: 'leave' | 'click' | 'select' }
  | { type: 'swallow'; zone: Zone; sinceEnterMs: number }
  | { type: 'select'; item: string };

export const LEGACY_OPTIONS: HoverMenuOptions = { clickGuardMs: 250, closeDelayMs: 0, guardMenuClicks: true, ignoreTouchHover: false };
export const FRESH_OPTIONS: HoverMenuOptions = { clickGuardMs: 250, closeDelayMs: 150, guardMenuClicks: false, ignoreTouchHover: true };

export class HoverMenu {
  open = false;
  private lastEnter: number | null = null;
  private closeTimer: unknown = null;
  private readonly o: Required<HoverMenuOptions>;
  private readonly emit: (e: MenuEvent) => void;

  constructor(options: HoverMenuOptions = {}, emit: (e: MenuEvent) => void = () => {}) {
    this.emit = emit;
    this.o = {
      clickGuardMs: 250,
      closeDelayMs: 0,
      guardMenuClicks: true,
      ignoreTouchHover: false,
      now: () => Date.now(),
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
      ...options,
    };
  }

  /** Con trỏ đi vào nút hoặc menu. */
  enter(zone: Zone, pointer: PointerKind = 'mouse'): void {
    if (pointer === 'touch' && this.o.ignoreTouchHover) return;
    this.cancelClose();
    this.lastEnter = this.o.now();
    if (zone === 'trigger' && !this.open) this.setOpen(true, 'hover');
  }

  /** Con trỏ rời một vùng. `to` là vùng nó đi tới (relatedTarget), null nếu ra ngoài cả hai. */
  leave(_from: Zone, to: Zone | null): void {
    if (to !== null || !this.open) return;
    if (this.o.closeDelayMs <= 0) {
      this.setOpen(false, 'leave');
      return;
    }
    this.cancelClose();
    this.closeTimer = this.o.setTimer(() => {
      this.closeTimer = null;
      if (this.open) this.setOpen(false, 'leave');
    }, this.o.closeDelayMs);
  }

  /** Click vào nút mở (`item` rỗng) hoặc vào một mục trong menu. Trả true nếu click bị nuốt. */
  click(zone: Zone, item?: string): boolean {
    const guarded = zone === 'trigger' || this.o.guardMenuClicks;
    if (guarded && this.lastEnter !== null) {
      const since = this.o.now() - this.lastEnter;
      if (since < this.o.clickGuardMs) {
        this.emit({ type: 'swallow', zone, sinceEnterMs: since });
        return true;
      }
    }
    if (zone === 'trigger') {
      this.setOpen(!this.open, 'click');
    } else if (item && this.open) {
      this.emit({ type: 'select', item });
      this.setOpen(false, 'select');
    }
    return false;
  }

  dispose(): void {
    this.cancelClose();
    this.lastEnter = null;
  }

  private cancelClose() {
    if (this.closeTimer !== null) {
      this.o.clearTimer(this.closeTimer);
      this.closeTimer = null;
    }
  }

  private setOpen(open: boolean, by: 'hover' | 'click' | 'leave' | 'select') {
    this.open = open;
    if (open) this.emit({ type: 'open', by: by as 'hover' | 'click' });
    else this.emit({ type: 'close', by: by as 'leave' | 'click' | 'select' });
  }
}

/** Đồng hồ giả cho test và demo: `advance(ms)` chạy các hẹn giờ tới hạn theo thứ tự. */
export function fakeClock() {
  let t = 0;
  let seq = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => t,
    setTimer: (fn: () => void, ms: number) => {
      const id = ++seq;
      timers.set(id, { at: t + ms, fn });
      return id;
    },
    clearTimer: (id: unknown) => {
      timers.delete(id as number);
    },
    advance(ms: number) {
      const end = t + ms;
      for (;;) {
        let next: [number, { at: number; fn: () => void }] | null = null;
        for (const e of timers) if (e[1].at <= end && (!next || e[1].at < next[1].at)) next = e;
        if (!next) break;
        timers.delete(next[0]);
        t = next[1].at;
        next[1].fn();
      }
      t = end;
    },
  };
}
```
:::

## Đi qua code

**`HoverMenu`** không biết gì về DOM. Nó nhận bốn loại sự kiện đã được dịch sẵn: `enter(zone, pointer)`, `leave(from, to)`, `click(zone, item)`, `dispose()`. `zone` là `'trigger'` hay `'menu'`; `to` trong `leave` là vùng chuột đi tới (đã tra từ `relatedTarget`), `null` nếu ra ngoài cả hai. Nhờ vậy cùng một lớp chạy được với listener DOM thật, với React, và với test.

**Tuỳ chọn** tách bốn quyết định mà bản gốc gộp làm một: `clickGuardMs` (250), `closeDelayMs` (bản gốc 0, bản mới 150), `guardMenuClicks` (bản gốc có, bản mới không), `ignoreTouchHover` (bản gốc không, bản mới có). `LEGACY_OPTIONS` và `FRESH_OPTIONS` là hai bộ dựng sẵn.

**`enter`** bỏ qua cú rê có `pointer === 'touch'` khi `ignoreTouchHover` bật: với Pointer Events, cú chạm sinh `pointerenter` có `pointerType: 'touch'`, phân biệt được với chuột. Cú chạm khi đó đi thẳng đường click, bật menu như một nút bình thường; không cần chốt thời gian để sửa hậu quả của một lần mở giả. Rê thật thì huỷ hẹn giờ đóng nếu có, ghi mốc, và mở nếu đang đóng.

**`leave`** không làm gì nếu chuột đi sang vùng kia. Ra ngoài cả hai thì hẹn đóng sau `closeDelayMs`; lần `enter` kế tiếp trong khoảng đó huỷ hẹn giờ. Với độ trễ 0, đóng ngay như bản gốc.

**`click`** chỉ kiểm chốt cho nút mở (trừ khi `guardMenuClicks` bật), trả `true` nếu click bị nuốt để nơi gọi gọi `preventDefault`. Click lên nút bật tắt menu; click lên mục chọn mục và đóng.

**`fakeClock()`** cho `now`, `setTimer`, `clearTimer` và `advance(ms)`, chạy hẹn giờ tới hạn theo đúng thứ tự. Test và ba kịch bản trong demo dùng nó, nên "180ms" là đúng 180ms, không phụ thuộc máy chậm hay nhanh.

## Tại sao không làm cách khác?

**Chỉ mở bằng click.** Đơn giản nhất và hợp với đa số menu. Mở bằng rê chuột hợp khi menu là thứ người dùng hay "liếc" (hovercard, menu điều hướng nhiều tầng). Nếu đã chọn rê chuột thì phải lo phần chốt.

**Chặn bằng cờ "vừa mở bằng rê".** Đặt cờ khi mở bằng rê, click đầu tiên sau đó thì bỏ qua rồi xoá cờ. Cách này không cần thời gian, nhưng sai khi người dùng rê vào, đọc menu ba giây, rồi bấm nút để đóng: cú bấm đó bị nuốt. Mốc thời gian phân biệt được "bấm theo quán tính" với "bấm có chủ ý".

**Tam giác ý định (safe triangle).** Menu nhiều tầng hay dùng vùng tam giác từ vị trí chuột tới mép menu con: chuột di chuyển trong tam giác đó thì chưa đóng. Chính xác hơn một độ trễ cố định nhưng phức tạp hơn nhiều; với một menu một tầng ngay dưới nút, 150ms là đủ.

**Dính menu sát nút.** Xoá khe thì `relatedTarget` luôn là menu, bản gốc chạy đúng. Nhưng thiết kế hay cần một mũi tên hay khoảng cách nhỏ; một độ trễ đóng không ép thiết kế phải chiều code.

## Edge case và cạm bẫy

- **Bàn phím.** Rê chuột không tồn tại với người dùng bàn phím. Nút vẫn phải mở menu bằng Enter hay Space, và `aria-expanded` phải theo trạng thái. Click sinh ra từ bàn phím có `event.detail === 0`; nếu người dùng vừa rê chuột rồi nhấn Enter trong 250ms, chốt vẫn nuốt nó, nên muốn chắc thì bỏ qua chốt khi `detail` bằng 0.
- **Bút cảm ứng.** `pointerType: 'pen'` có thể rê (hover) thật trên một số thiết bị. Bản viết lại coi pen như chuột.
- **Hẹn giờ còn treo khi gỡ.** `dispose()` huỷ hẹn giờ đóng; quên gọi thì hẹn giờ chạy sau khi component đã gỡ và cố đổi trạng thái.
- **`mouseleave` ra khỏi cửa sổ.** Chuột rời khỏi trình duyệt cho `relatedTarget` là `null`, đúng là "ra ngoài cả hai", menu đóng sau độ trễ.
- **Đồng hồ lùi.** `Date.now()` có thể nhảy khi đồng hồ hệ thống đổi. Với khoảng 250ms, `performance.now()` là lựa chọn chắc hơn; `HoverMenu` nhận `now` từ ngoài nên đổi được.

## Dùng trong dự án

```tsx
import { useEffect, useRef, useState } from 'react';
import { FRESH_OPTIONS, HoverMenu, type Zone } from './lib/hoverMenu';

const zoneOf = (el: EventTarget | null): Zone | null =>
  el instanceof Element ? ((el.closest('[data-zone]')?.getAttribute('data-zone') as Zone) ?? null) : null;

export function MoreMenu({ items, onPick }: { items: string[]; onPick: (item: string) => void }) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HoverMenu | null>(null);
  useEffect(() => {
    const m = new HoverMenu({ ...FRESH_OPTIONS, now: () => performance.now() }, (e) => {
      if (e.type === 'select') onPick(e.item);
      setOpen(m.open);
    });
    menu.current = m;
    return () => m.dispose();
  }, [onPick]);

  return (
    <div style={{ position: 'relative' }}>
      <button
        data-zone='trigger'
        aria-haspopup='menu'
        aria-expanded={open}
        onPointerEnter={(e) => menu.current?.enter('trigger', e.pointerType as 'mouse')}
        onPointerLeave={(e) => menu.current?.leave('trigger', zoneOf(e.relatedTarget))}
        onClick={(e) => {
          if (menu.current?.click('trigger')) e.preventDefault();
        }}
      >
        ⋯
      </button>
      {open && (
        <div data-zone='menu' role='menu' onPointerLeave={(e) => menu.current?.leave('menu', zoneOf(e.relatedTarget))}>
          {items.map((it) => (
            <button key={it} role='menuitem' onClick={() => menu.current?.click('menu', it)}>{it}</button>
          ))}
        </div>
      )}
    </div>
  );
}
```

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { FRESH_OPTIONS, HoverMenu, LEGACY_OPTIONS, fakeClock, type MenuEvent } from './hoverMenu';

function setup(options = LEGACY_OPTIONS) {
  const clock = fakeClock();
  const events: MenuEvent[] = [];
  const menu = new HoverMenu({ ...options, ...clock }, (e) => events.push(e));
  return { clock, events, menu };
}

describe('hoverMenu', () => {
  it('click ngay sau khi rê vào bị nuốt, menu vẫn mở', () => {
    const { clock, menu } = setup();
    menu.enter('trigger');
    clock.advance(100);
    expect(menu.click('trigger')).toBe(true);
    expect(menu.open).toBe(true);
  });

  it('click sau 250ms là click bình thường, đóng menu', () => {
    const { clock, menu } = setup();
    menu.enter('trigger');
    clock.advance(400);
    expect(menu.click('trigger')).toBe(false);
    expect(menu.open).toBe(false);
  });

  it('bản gốc: khe giữa nút và menu đóng menu ngay', () => {
    const { menu } = setup();
    menu.enter('trigger');
    menu.leave('trigger', null);
    expect(menu.open).toBe(false);
  });

  it('bản mới: vào menu trong độ trễ thì không đóng, và chọn nhanh được', () => {
    const { clock, events, menu } = setup(FRESH_OPTIONS);
    menu.enter('trigger');
    clock.advance(300);
    menu.leave('trigger', null);
    clock.advance(60);
    menu.enter('menu');
    clock.advance(500);
    expect(menu.open).toBe(true);
    menu.enter('menu');
    clock.advance(100);
    expect(menu.click('menu', 'Lưu')).toBe(false);
    expect(events.at(-2)).toEqual({ type: 'select', item: 'Lưu' });
  });

  it('bản gốc nuốt cú chọn nhanh trong menu', () => {
    const { clock, menu } = setup();
    menu.enter('trigger');
    clock.advance(400);
    menu.enter('menu');
    clock.advance(180);
    expect(menu.click('menu', 'Ẩn')).toBe(true);
  });

  it('cú chạm: bản gốc mở bằng rê giả rồi nuốt click, bản mới mở bằng click', () => {
    const a = setup();
    a.menu.enter('trigger', 'touch');
    a.menu.click('trigger');
    expect(a.menu.open).toBe(true);
    const b = setup(FRESH_OPTIONS);
    b.menu.enter('trigger', 'touch');
    expect(b.menu.open).toBe(false);
    b.menu.click('trigger');
    expect(b.events).toEqual([{ type: 'open', by: 'click' }]);
  });
});
```
:::

## So với thư viện và chuẩn web

- **Pointer Events** (W3C) cho `pointerType` để phân biệt chuột, chạm và bút, và cho `pointerenter`/`pointerleave` thay cặp sự kiện chuột.
- **Floating UI** có `useHover` với `delay`, `restMs` và `safePolygon()` (vùng an toàn hình đa giác giữa nút và menu), cộng `useClick` với tuỳ chọn để click không đóng menu vừa mở bằng rê; theo tôi biết đó là bản đầy đủ của đúng bài toán này.
- **Radix UI** HoverCard có `openDelay` và `closeDelay`; menu thả xuống của Radix chỉ mở bằng click hay bàn phím.
- **WAI-ARIA Authoring Practices** (mẫu menu button): nút có `aria-haspopup` và `aria-expanded`, mở bằng Enter, Space hoặc mũi tên xuống; rê chuột là cách mở bổ sung, không thay thế.
- Trong series: [định vị popover, tooltip nhóm và hovercard](/blogs/facebook-popover-tooltip), [preload code và data ngay khi người dùng hover](/blogs/facebook-preload-on-hover), [Pressable, press-out và focus-visible tự viết](/blogs/facebook-pressable).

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
- **#310 Menu mở khi rê chuột, nuốt click 250ms** (bài này)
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




