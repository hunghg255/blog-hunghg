---
title: 'Học từ Telegram #82: Đổi 60 lần mỗi giây mà component không render lại'
description: 'Thanh tua video cần cập nhật ở mỗi khung hình. Đặt thời gian vào useState là kéo cả trình phát render theo. Telegram Web A dùng signal: giá trị đi thẳng tới đúng một thanh div. Viết lại cho React, kèm số đo.'
date: '2027-01-02T01:05'
series: telegram
seriesOrder: 82
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-signal.png
tags: ['telegram', 'performance', 'react', 'signals', 'rendering']
---

Video đang chạy. Thanh tua nhích ở mỗi khung hình, đồng hồ đổi mỗi giây. Cách viết tự nhiên nhất:

```tsx
const [time, setTime] = useState(0);
// requestAnimationFrame → setTime(video.currentTime)
```

Mỗi lần `setTime` là một lần render component đó **và mọi thứ nó vẽ ra**: nút bấm, phụ đề, 400 bình luận bên dưới. Sáu mươi lần mỗi giây, để đổi đúng một thuộc tính `width`.

> [!TIP]
> **Tóm tắt**
> - Signal là một giá trị kèm danh sách người nghe. Đọc bằng cách gọi hàm, ghi bằng hàm khác, **không dính gì tới render**.
> - Thứ đổi mỗi khung (thanh tua, vị trí cuộn, con trỏ) thì nghe signal rồi ghi thẳng vào DOM.
> - Thứ đổi thưa (đồng hồ từng giây) thì suy ra một giá trị nhỏ từ signal, và chỉ render khi giá trị đó đổi.
> - Nếu chỉ khổ vì danh sách con nặng, bọc `memo` cho nó trước. Nhiều khi thế là đủ.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-signal" title="Demo tg-signal" loading="lazy" style="height: 650px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-signal" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgSignal.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgSignal.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Đo cả ba**. Trình phát đứng chung component với 400 bình luận, và thời gian đổi 300 lần, tức năm giây video.

## Telegram làm thế nào?

[createSignal](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/util/signals.ts#L27-L82) của Web A dài chừng năm mươi dòng và không biết gì về giao diện. Nó trả về một cặp: hàm đọc có gắn thêm `subscribe`, và hàm ghi:

```ts
function setter(newValue: T) {
  if (state.value === newValue) {
    return;
  }

  state.value = newValue;
  state.effects.runCallbacks();
}
```

Thời gian của video là [một signal dùng chung](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/hooks/useCurrentTimeSignal.ts#L5), và hai nơi đọc nó theo hai cách.

**Thanh tua cần từng khung.** [SeekLine](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/components/mediaViewer/SeekLine.tsx#L149-L153) đặt signal vào danh sách phụ thuộc của effect, rồi ghi thẳng vào DOM:

```ts
useLayoutEffect(() => {
  if (!progressRef.current) return;
  const progress = round((getSelectedTime() / duration) * 100, 2);
  progressRef.current.style.width = `${progress}%`;
}, [getSelectedTime, duration]);
```

`getSelectedTime` là hàm, tham chiếu của nó không bao giờ đổi. Trong React thật thì effect này chỉ chạy một lần. Teact, thư viện giao diện Telegram tự viết, [lọc ra các signal trong danh sách phụ thuộc](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/lib/teact/teact.ts#L799) và chạy lại effect khi chúng đổi, không qua render.

**Đồng hồ chỉ cần từng giây.** [VideoPlayerControls](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/components/mediaViewer/VideoPlayerControls.tsx#L104) làm tròn trước khi dùng:

```ts
const currentTime = useDerivedState(() => Math.trunc(getCurrentTime()), [getCurrentTime]);
```

[useDerivedState](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/hooks/useDerivedState.ts#L29-L49) tính lại mỗi lần signal đổi, nhưng chỉ gọi render khi kết quả khác lần trước.

## Cơ chế bên dưới

Hãy hỏi mỗi giá trị hai câu: nó đổi bao nhiêu lần một giây, và bao nhiêu phần của trang phụ thuộc vào nó?

| | đổi mỗi giây | ảnh hưởng | nên đặt ở |
| --- | --- | --- | --- |
| vị trí thanh tua | 60 | một `div` | signal, ghi DOM |
| đồng hồ | 1 | một dòng chữ | suy ra từ signal |
| đang phát hay dừng | hiếm | nhiều nút | state |

Render là cách hay để lo những thay đổi lan rộng. Với thay đổi chỉ chạm một `div`, nó là một con đường vòng rất dài: gọi lại component, dựng cây mới, so với cây cũ, rồi kết luận rằng chỉ có `width` khác.

Số đo trong Chromium trên máy ảo 4 nhân Xeon 2,1 GHz, bản build production, 300 lần cập nhật:

| | thời gian | component cha render |
| --- | --- | --- |
| `useState` | 57,6 ms | 300 lần |
| `useState`, danh sách bọc `memo` | 4,3 ms | 300 lần |
| signal | 1 ms | 0 lần |

Dòng giữa đáng chú ý. Phần lớn chi phí nằm ở 400 bình luận, và `memo` gỡ được gần hết.

## Viết lại

```ts title=src/lib/tgSignal.ts
export function createSignal<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  const read = Object.assign(() => value, {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  }) as Signal<T>;
  const write = (next: T) => {
    if (Object.is(value, next)) return;
    value = next;
    // chép ra trước: listener có thể huỷ hoặc thêm đăng ký ngay trong lúc chạy
    for (const listener of [...listeners]) listener();
  };
  return [read, write] as const;
}

/** Chạy `effect` lúc gắn vào trang và mỗi lần signal đổi. Dùng để ghi thẳng vào DOM. */
export function useSignalEffect(signal: Signal<unknown>, effect: () => void) {
  const latest = useRef(effect);
  useLayoutEffect(() => {
    latest.current = effect;
  });
  useLayoutEffect(() => {
    const run = () => latest.current();
    run();
    return signal.subscribe(run);
  }, [signal]);
}

/** Chỉ render lại khi kết quả của `map` đổi. `map` phải trả giá trị so được bằng Object.is. */
export function useDerived<T, R extends string | number | boolean | null | undefined>(signal: Signal<T>, map: (value: T) => R) {
  const snapshot = () => map(signal());
  return useSyncExternalStore(signal.subscribe, snapshot, snapshot);
}
```

::: spoiler Xem toàn bộ src/lib/tgSignal.ts

```ts title=src/lib/tgSignal.ts
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

/**
 * Giá trị đổi liên tục mà không kéo component render theo.
 * Theo ý tưởng util/signals.ts, useSignalEffect và useDerivedState của Telegram Web A. Viết lại từ đầu cho React.
 */
export type Signal<T> = (() => T) & { subscribe(listener: () => void): () => void };

export function createSignal<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  const read = Object.assign(() => value, {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  }) as Signal<T>;
  const write = (next: T) => {
    if (Object.is(value, next)) return;
    value = next;
    // chép ra trước: listener có thể huỷ hoặc thêm đăng ký ngay trong lúc chạy
    for (const listener of [...listeners]) listener();
  };
  return [read, write] as const;
}

/** Signal sống cùng component. Đổi giá trị không làm component render lại. */
export function useSignal<T>(initial: T) {
  return useState(() => createSignal(initial))[0];
}

/** Chạy `effect` lúc gắn vào trang và mỗi lần signal đổi. Dùng để ghi thẳng vào DOM. */
export function useSignalEffect(signal: Signal<unknown>, effect: () => void) {
  const latest = useRef(effect);
  useLayoutEffect(() => {
    latest.current = effect;
  });
  useLayoutEffect(() => {
    const run = () => latest.current();
    run();
    return signal.subscribe(run);
  }, [signal]);
}

/** Chỉ render lại khi kết quả của `map` đổi. `map` phải trả giá trị so được bằng Object.is. */
export function useDerived<T, R extends string | number | boolean | null | undefined>(signal: Signal<T>, map: (value: T) => R) {
  const snapshot = () => map(signal());
  return useSyncExternalStore(signal.subscribe, snapshot, snapshot);
}
```

:::

## Đi qua code

- **`Object.is` trước khi báo.** Ghi lại giá trị cũ thì không ai bị gọi.
- **`[...listeners]`** chép danh sách trước khi chạy. Một người nghe có thể huỷ đăng ký ngay trong lúc được gọi.
- **`latest.current`** giữ bản mới nhất của effect, nên effect đọc được props mới mà không phải đăng ký lại.
- **`useSyncExternalStore`** là cách React cho phép đọc nguồn bên ngoài. Nó so `snapshot` bằng `Object.is` và bỏ qua khi bằng nhau, đúng việc `useDerivedState` làm.
- **`map` chỉ được trả giá trị đơn.** Trả `{ ... }` mới ở mỗi lần đọc thì React sẽ render mãi rồi báo lỗi. Kiểu dữ liệu ở đây chặn luôn chuyện đó.

**Khác bản gốc:** Teact cho effect thường nghe signal. React thì không, nên phải có hook riêng. Telegram còn có `useThrottledSignal` để làm thưa.

## Edge case và cạm bẫy

- **Hai nơi cùng ghi một thuộc tính.** JSX có `style={{ width }}` và effect cũng ghi `width` thì lần render sau sẽ đè lên. Thuộc tính nào giao cho signal thì đừng viết trong JSX.
- **Đọc signal khi render** mà không qua `useDerived` thì có giá trị đúng lúc đó, rồi cũ dần. Lỗi này im lặng.
- **Server render.** DOM ghi từ effect chỉ có sau khi trang chạy JavaScript. Giá trị ban đầu phải đúng sẵn trong HTML.
- **Lạm dụng.** App toàn signal thì khó lần: không còn nhìn component mà biết khi nào nó đổi.

## Dùng trong dự án

Vị trí cuộn, kéo thả, thanh tiến trình tải lên, mức âm lượng micro, toạ độ chuột. Dấu hiệu nhận biết: React DevTools cho thấy một component render vài chục lần mỗi giây, mà mắt bạn chỉ thấy một chỗ nhúc nhích.

## Kiểm thử

Phần lõi không có React nên test như một hàm thường: ghi trùng không báo, huỷ giữa chừng không làm hỏng người nghe khác.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgSignal.test.ts
import { expect, it } from 'vitest';
import { createSignal } from './tgSignal';

it('chỉ báo khi giá trị đổi thật, và huỷ được ngay trong lúc đang báo', () => {
  const [time, setTime] = createSignal(0);
  const seen: number[] = [];
  const stop = time.subscribe(() => {
    seen.push(time());
    if (time() === 2) stop();
  });
  let other = 0;
  time.subscribe(() => other++);
  for (const value of [0, 1, 1, 2, 3]) setTime(value);
  expect(seen).toEqual([1, 2]);
  expect(other).toBe(3);
});
```

:::

## So với thư viện và chuẩn web

- **Preact Signals, Jotai, Zustand** đều cho đọc một mẩu nhỏ của trạng thái. Đã dùng một trong số đó thì khỏi viết thêm.
- **`useRef` cộng ghi DOM trong `requestAnimationFrame`** là cùng ý tưởng cho một chỗ duy nhất. Signal đáng giá khi có từ hai nơi cùng nghe.
- **React Compiler** tự bọc nhớ danh sách con, tức là đưa bạn tới dòng giữa của bảng mà không phải viết `memo`.
- **[Bài 25](/blogs/telegram-heavy-animation-gate)** lo chiều ngược lại: hoãn render khi đang có animation.

## Nguồn

Đọc từ [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819) (giấy phép GPL-3.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (95 bài, đọc theo thứ tự).

::: spoiler Xem nhanh các bài trong phần 13 tới 15

*Phần 13: render và tính toán*

- **#82 Signal: đổi 60 lần một giây, không render lại** (bài này)
- [#83 Đóng băng props của hộp thoại đang đóng](/blogs/telegram-frozen-props)
- [#84 Đo trước rồi ghi vào đúng một vùng nhớ](/blogs/telegram-exact-write)
- [#85 Tìm link bắt đầu từ dấu chấm](/blogs/telegram-link-scan)
- [#86 Danh sách sống không truy vấn lại](/blogs/telegram-live-view)

*Phần 14: mạng*

- [#87 Đua kết nối nhưng biết chờ đường tốt hơn](/blogs/telegram-connection-race)
- [#88 Nhịp tim co giãn theo độ trễ](/blogs/telegram-heartbeat)
- [#89 Mốc liền mạch: việc xong lộn xộn vẫn an toàn](/blogs/telegram-prefix-commit)
- [#90 Nhớ những mẩu đã mở được file](/blogs/telegram-startup-parts)

*Phần 15: đồ hoạ và tương tác*

- [#91 Kính lỏng trong một shader](/blogs/telegram-liquid-glass)
- [#92 Nhận ra hình vẽ tay không cần máy học](/blogs/telegram-unistroke)
- [#93 Làm rõ ảnh tối theo 16 ô](/blogs/telegram-clahe)
- [#94 Trích dẫn bám chỗ cũ khi tin bị sửa](/blogs/telegram-quote-anchor)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
