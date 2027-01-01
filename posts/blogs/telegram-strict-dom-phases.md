---
title: 'Học từ Telegram #26: Vá getter để bắt layout thrashing ngay lúc dev'
description: 'Telegram Web A chia mỗi khung thành pha đo và pha ghi, rồi thay getter của trình duyệt bằng bản có kiểm tra, để ai đọc layout sai lúc là thấy lỗi ngay.'
date: '2027-01-01T08:02'
series: telegram
seriesOrder: 26
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-strict-dom.png
tags: ['telegram', 'performance', 'dom', 'layout', 'debugging']
---

Code review nào cũng từng có câu: "chỗ này đọc `offsetHeight` ngay sau khi sửa style, coi chừng layout thrashing". Rồi ba tháng sau nó lại xuất hiện, ở một component khác, do một người khác viết. Quy ước nằm trong đầu người thì không giữ được lâu.

Bài [đọc trước ghi sau](/blogs/facebook-read-then-write-dom) đã nói về cách gom đọc và ghi của Facebook. Bài này nói về phần Telegram Web A làm thêm: **biến quy ước đó thành lỗi đỏ trong console**, bằng cách vá thẳng vào các getter gốc của trình duyệt khi chạy bản dev.

> [!TIP]
> **Tóm tắt**
> - Mỗi khung hình chia hai pha: **đo** hết, rồi mới **ghi**. Một biến `phase` nhớ đang ở pha nào.
> - Bản dev thay getter của `offsetWidth`, `scrollTop`, `getBoundingClientRect`… bằng bản có kiểm tra: đọc trong pha ghi là báo lỗi.
> - Chiều ngược lại dùng `MutationObserver`: DOM bị sửa trong pha đo cũng báo lỗi.
> - Mẹo khó nhất là thời điểm: pha ghi phải nằm trong **microtask riêng**, nếu không `MutationObserver` sẽ gọi lại khi biến `phase` đã đổi.
> - Bộ canh của Telegram có một ngoại lệ viết nhầm, làm nó bỏ qua mọi thay đổi về phần tử con.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-strict-dom" title="Demo tg-strict-dom" loading="lazy" style="height: 800px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-strict-dom" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgStrictDom.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgStrictDom.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Xen kẽ đọc và ghi**: log ghi 300 lần đọc `offsetWidth` sai pha. Bấm **Đọc hết rồi ghi**: không có lỗi nào, và con số mili giây thường nhỏ hơn. Bấm **Sửa DOM ngoài luồng**: một dòng `style.opacity = …` viết thẳng cũng bị bắt.

## Telegram làm thế nào?

### Bốn lượt trong một khung

[`lib/fasterdom/fasterdom.ts`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/fasterdom/fasterdom.ts#L9-L58) chạy một chuỗi cố định mỗi khung: đo, ghi, **đo lại**, ghi lại. Hai lượt sau dành cho trường hợp buộc phải biết kích thước ngay sau khi vừa sửa (`requestForcedReflow`). Nó vẫn tốn một lần tính layout, nhưng là một lần cho cả trang chứ không phải một lần cho mỗi component.

Giữa các lượt là `Promise.resolve().then(…)`, kèm một comment nói rõ lý do:

```ts
  // We use promises to provide correct order for Mutation Observer callback microtasks
```

### Vá getter gốc

[`stricterdom.ts, setupLayoutDetectors`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/fasterdom/stricterdom.ts#L94-L134) đi qua một bảng những thứ gây tính layout ([`layoutCauses.ts`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/fasterdom/layoutCauses.ts#L3-L46), lấy từ danh sách nổi tiếng của Paul Irish) và thay từng getter:

```ts
Object.defineProperty(prototype, prop, {
  get() {
    onMeasure(prop);
    return nativeGetter.call(this);
  },
});
```

Chế độ này chỉ bật khi chạy bản dev ([`index.tsx`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/index.tsx#L45)), nên người dùng thật không trả giá gì.

### Danh sách ngoại lệ

Phần thật thà nhất của file là [`setupMutationObserver`](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/fasterdom/stricterdom.ts#L161-L205): sáu lần `return` sớm. Phần tử đã rời trang, vùng có `data-stricterdom-ignore`, nội dung `contentEditable`, thuộc tính `data-*`, thẻ `<details>` tự đổi `open`… Trình duyệt và thư viện ngoài cũng sửa DOM, và chúng không biết quy ước của bạn. Một bộ canh báo oan vài lần mỗi ngày sẽ bị tắt trong một tuần.

Nhưng một trong các ngoại lệ đó rộng hơn ý định của người viết:

```ts
if (type === 'childList' && target instanceof HTMLElement && target.contentEditable) {
  return;
}
```

`contentEditable` không trả về `true/false` mà trả về **chuỗi**. Phần tử bình thường cho ra `"inherit"`, và chuỗi khác rỗng thì luôn được coi là đúng. Nên theo đoạn code này, mọi lần thêm hay bớt phần tử con trong HTML đều được bỏ qua, và bộ canh chỉ còn bắt được thay đổi thuộc tính. Thứ cần dùng là `target.isContentEditable`, mới là kiểu boolean. Bản viết lại không có ngoại lệ này, nên bắt được cả hai.

Một chi tiết dễ làm người đọc giật mình: `scrollTop` ghi được, mà lời gọi trên chỉ khai báo `get`. Setter có mất không? Không. Với thuộc tính đã có sẵn, `defineProperty` giữ nguyên phần không được nhắc tới. Nhưng chép mẫu này sang một object **chưa có** thuộc tính đó thì nó thành chỉ đọc. Bản viết lại chép cả descriptor cho rõ ý.

## Bên trong trình duyệt: cuộc đua của các microtask

`MutationObserver` không gọi ngay khi DOM đổi. Nó xếp một microtask, chạy khi đoạn code hiện tại xong.

```mermaid
sequenceDiagram
  participant F as Khung hình
  participant P as Biến phase
  participant O as MutationObserver
  F->>P: microtask 1: phase = mutate
  F->>F: chạy các việc ghi
  Note over O: DOM đổi, xếp microtask 2
  Note over F: microtask 1 xong mới xếp microtask 3
  O->>P: microtask 2: đọc phase, vẫn là mutate
  F->>P: microtask 3: phase = measure
```

Nếu viết gọn thành `phase = 'mutate'; chạyViệcGhi(); phase = 'measure';` trong cùng một hàm, thì lúc observer được gọi, `phase` đã quay về `measure` và **mọi** thay đổi hợp lệ đều bị báo lỗi. Tách thành hai `.then` là đủ.

## Viết lại

Bộ lập lịch:

```ts title=src/lib/tgStrictDom.ts
export function createPhaseScheduler(nextFrame: (run: () => void) => void = (run) => requestAnimationFrame(run)) {
  let phase: Phase = 'measure';
  let measures: (() => void)[] = [];
  let mutations: (() => void)[] = [];
  let scheduled = false;

  const runAll = (tasks: (() => void)[]) => {
    for (const task of tasks) {
      try {
        task();
      } catch (error) {
        // một việc lỗi không được kéo đổ cả frame
        console.error(error);
      }
    }
  };

  const flush = () => {
    scheduled = false;
    const currentMeasures = measures;
    measures = [];
    runAll(currentMeasures);

    // Pha ghi nằm trong microtask riêng. MutationObserver cũng báo bằng microtask, nên khi nó gọi lại
    // thì biến `phase` vẫn còn đúng là pha đã gây ra thay đổi.
    Promise.resolve()
      .then(() => {
        phase = 'mutate';
        const currentMutations = mutations;
        mutations = [];
        runAll(currentMutations);
      })
      .then(() => {
        phase = 'measure';
      });
  };

  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    nextFrame(flush);
  };

  return {
    getPhase: () => phase,
    measure(task: () => void) {
      measures.push(task);
      schedule();
    },
    mutate(task: () => void) {
      mutations.push(task);
      schedule();
    },
  };
}
```

Phần vá getter, viết cho object bất kỳ để test được không cần trình duyệt:

```ts title=src/lib/tgStrictDom.ts
/** Bọc getter/hàm gốc để được báo mỗi lần có ai đọc. Trả về hàm khôi phục đúng như cũ. */
export function patchReads(
  proto: object,
  names: readonly string[],
  onRead: (name: string, self: unknown) => void,
): () => void {
  const originals = new Map<string, PropertyDescriptor>();
  for (const name of names) {
    const descriptor = Object.getOwnPropertyDescriptor(proto, name);
    if (!descriptor?.configurable) continue;
    if (descriptor.get) {
      const { get } = descriptor;
      originals.set(name, descriptor);
      // giữ nguyên setter: thiếu nó thì `el.scrollTop = 0` hỏng luôn
      Object.defineProperty(proto, name, {
        ...descriptor,
        get(this: unknown) {
          onRead(name, this);
          return get.call(this);
        },
      });
    } else if (typeof descriptor.value === 'function') {
      const method = descriptor.value as AnyFn;
      originals.set(name, descriptor);
      Object.defineProperty(proto, name, {
        ...descriptor,
        value(this: unknown, ...args: unknown[]) {
          onRead(name, this);
          return method.apply(this, args);
        },
      });
    }
  }
  return () => {
    for (const [name, descriptor] of originals) Object.defineProperty(proto, name, descriptor);
  };
}
```

::: spoiler Xem toàn bộ src/lib/tgStrictDom.ts

```ts title=src/lib/tgStrictDom.ts
/**
 * Hai pha đo và sửa DOM, kèm bộ bắt lỗi chỉ bật lúc dev, theo ý tưởng fasterdom/stricterdom của Telegram Web A.
 * Viết lại từ đầu. Khác bản gốc: chỉ canh bên trong `root`, và lỗi có kèm phần tử gây ra.
 */
export type Phase = 'measure' | 'mutate';

export interface Violation {
  kind: 'measure-in-mutate' | 'mutate-in-measure';
  /** tên thuộc tính vừa đọc, hoặc kiểu thay đổi vừa bắt được */
  detail: string;
  target: Node | undefined;
}

// ---------------------------------------------------------------- 1. Bộ lập lịch hai pha

export function createPhaseScheduler(nextFrame: (run: () => void) => void = (run) => requestAnimationFrame(run)) {
  let phase: Phase = 'measure';
  let measures: (() => void)[] = [];
  let mutations: (() => void)[] = [];
  let scheduled = false;

  const runAll = (tasks: (() => void)[]) => {
    for (const task of tasks) {
      try {
        task();
      } catch (error) {
        // một việc lỗi không được kéo đổ cả frame
        console.error(error);
      }
    }
  };

  const flush = () => {
    scheduled = false;
    const currentMeasures = measures;
    measures = [];
    runAll(currentMeasures);

    // Pha ghi nằm trong microtask riêng. MutationObserver cũng báo bằng microtask, nên khi nó gọi lại
    // thì biến `phase` vẫn còn đúng là pha đã gây ra thay đổi.
    Promise.resolve()
      .then(() => {
        phase = 'mutate';
        const currentMutations = mutations;
        mutations = [];
        runAll(currentMutations);
      })
      .then(() => {
        phase = 'measure';
      });
  };

  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    nextFrame(flush);
  };

  return {
    getPhase: () => phase,
    measure(task: () => void) {
      measures.push(task);
      schedule();
    },
    mutate(task: () => void) {
      mutations.push(task);
      schedule();
    },
  };
}

// ---------------------------------------------------------------- 2. Vá những chỗ đọc layout

type AnyFn = (...args: unknown[]) => unknown;

/** Bọc getter/hàm gốc để được báo mỗi lần có ai đọc. Trả về hàm khôi phục đúng như cũ. */
export function patchReads(
  proto: object,
  names: readonly string[],
  onRead: (name: string, self: unknown) => void,
): () => void {
  const originals = new Map<string, PropertyDescriptor>();
  for (const name of names) {
    const descriptor = Object.getOwnPropertyDescriptor(proto, name);
    if (!descriptor?.configurable) continue;
    if (descriptor.get) {
      const { get } = descriptor;
      originals.set(name, descriptor);
      // giữ nguyên setter: thiếu nó thì `el.scrollTop = 0` hỏng luôn
      Object.defineProperty(proto, name, {
        ...descriptor,
        get(this: unknown) {
          onRead(name, this);
          return get.call(this);
        },
      });
    } else if (typeof descriptor.value === 'function') {
      const method = descriptor.value as AnyFn;
      originals.set(name, descriptor);
      Object.defineProperty(proto, name, {
        ...descriptor,
        value(this: unknown, ...args: unknown[]) {
          onRead(name, this);
          return method.apply(this, args);
        },
      });
    }
  }
  return () => {
    for (const [name, descriptor] of originals) Object.defineProperty(proto, name, descriptor);
  };
}

const ELEMENT_READS = ['clientWidth', 'clientHeight', 'scrollWidth', 'scrollHeight', 'scrollTop', 'getBoundingClientRect'];
const HTML_ELEMENT_READS = ['offsetWidth', 'offsetHeight', 'offsetTop', 'offsetLeft', 'innerText'];

/** Bật bộ canh cho một vùng. Gọi hàm trả về để gỡ. */
export function guardPhases(root: HTMLElement, getPhase: () => Phase, report: (violation: Violation) => void) {
  const onRead = (name: string, self: unknown) => {
    if (getPhase() === 'mutate' && self instanceof Node && root.contains(self)) {
      report({ kind: 'measure-in-mutate', detail: name, target: self });
    }
  };
  const restoreElement = patchReads(Element.prototype, ELEMENT_READS, onRead);
  const restoreHtmlElement = patchReads(HTMLElement.prototype, HTML_ELEMENT_READS, onRead);

  const observer = new MutationObserver((records) => {
    if (getPhase() === 'mutate') return;
    for (const record of records) {
      report({
        kind: 'mutate-in-measure',
        detail: record.type === 'attributes' ? `thuộc tính ${record.attributeName}` : record.type,
        target: record.target,
      });
    }
  });
  observer.observe(root, { childList: true, attributes: true, subtree: true });

  return () => {
    observer.disconnect();
    restoreHtmlElement();
    restoreElement();
  };
}
```

:::

## Đi qua code

- **`{ ...descriptor, get }`** giữ nguyên setter và các cờ khác. Khôi phục cũng bằng chính descriptor cũ.
- **`get.call(this)`** chứ không phải `get()`: getter của DOM kiểm tra `this` và ném lỗi "Illegal invocation" nếu sai.
- **`root.contains(self)`** giới hạn vùng canh. Nhờ vậy bật được cho từng phần của trang, và code của tiện ích mở rộng hay quảng cáo không làm bẩn log.

**Khác bản gốc:** chỉ canh trong một vùng; lỗi kèm phần tử gây ra để bấm vào là nhảy tới; không có lượt đo lại.

## Edge case và cạm bẫy

- **Đọc trước khi ai ghi gì thì rẻ.** Bộ canh vẫn báo, dù lần đọc đó không tốn gì. Đây là luật về kỷ luật, không phải máy đo hiệu năng.
- **Hai bản của cùng bộ vá** (hot reload nạp lại module) sẽ bọc chồng lên nhau. Phải gỡ bản cũ trước khi cài bản mới.
- **Iframe có `Element.prototype` riêng.** Phần tử trong iframe không đi qua getter đã vá.
- **Đừng bật ở production.** Mỗi lần đọc layout thêm một lời gọi hàm, và trình duyệt khó tối ưu getter đã bị thay.

## Dùng trong dự án

Ý tưởng lớn hơn hai pha đo và ghi: **quy ước nào kiểm được bằng máy thì để máy kiểm, ngay lúc dev**. Vài chỗ vá tương tự:

- Bọc `localStorage.setItem` để cảnh báo khi ghi quá 100KB, hoặc ghi trong lúc có animation.
- Bọc `fetch` để báo lỗi khi component gọi thẳng thay vì qua lớp API.
- Game canvas: bọc `getImageData` để cảnh báo khi nó bị gọi trong vòng lặp vẽ, vì nó bắt CPU chờ GPU.

Chỉ cần một file `dev-guards.ts` được import khi `import.meta.env.DEV`.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgStrictDom.test.ts
import { describe, expect, it } from 'vitest';
import { createPhaseScheduler, patchReads } from './tgStrictDom';

describe('strict dom', () => {
  it('chạy hết phần đo rồi mới tới phần ghi, dù đăng ký xen kẽ', async () => {
    let frame = () => {};
    const scheduler = createPhaseScheduler((run) => {
      frame = run;
    });
    const log: string[] = [];
    scheduler.mutate(() => log.push(`ghi 1 (${scheduler.getPhase()})`));
    scheduler.measure(() => log.push(`đo 1 (${scheduler.getPhase()})`));
    scheduler.mutate(() => log.push('ghi 2'));
    scheduler.measure(() => log.push('đo 2'));
    frame();
    await new Promise((resolve) => setTimeout(resolve));
    expect(log).toEqual(['đo 1 (measure)', 'đo 2', 'ghi 1 (mutate)', 'ghi 2']);
    expect(scheduler.getPhase()).toBe('measure');
  });

  it('bọc getter và hàm, giữ setter, và khôi phục được', () => {
    class Box {
      top = 5;
      get scrollTop() {
        return this.top;
      }
      set scrollTop(value: number) {
        this.top = value;
      }
      getRect() {
        return { top: this.top };
      }
    }
    const reads: string[] = [];
    const restore = patchReads(Box.prototype, ['scrollTop', 'getRect', 'khôngCó'], (name) => reads.push(name));
    const box = new Box();
    box.scrollTop = 9; // ghi: không tính là đọc
    expect(reads).toEqual([]);
    expect(box.scrollTop).toBe(9);
    expect(box.getRect()).toEqual({ top: 9 });
    expect(reads).toEqual(['scrollTop', 'getRect']);
    restore();
    expect(box.scrollTop).toBe(9);
    expect(reads.length).toBe(2);
  });
});
```

:::

## So với thư viện và chuẩn web

- **[fastdom](https://github.com/wilsonpage/fastdom)** có ý tưởng hai hàng đợi giống vậy, và cũng có một chế độ nghiêm ngặt riêng cho lúc dev.
- **Chrome DevTools** đánh dấu "Forced reflow" trong tab Performance. Nó đo thật, nhưng phải có người mở lên xem.
- **Long Animation Frames API** cho biết tổng thời gian tính layout bị ép trong một khung dài, đo được cả trên máy người dùng thật. Nó hợp để theo dõi, còn bộ canh này hợp để chặn từ đầu.

## Nguồn

Đọc từ [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819), bản mã nguồn tháng 12/2026, giấy phép GPL-3.0. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#26 Bắt layout thrashing bằng getter đã vá** (bài này)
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
- [#48 Cây Merkle cắt tỉa: kiểm và sửa khi chỉ giữ 32 byte](/blogs/telegram-merkle-proof)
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
