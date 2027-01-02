---
title: 'Học từ Telegram #83: Hộp thoại đang đóng thì đừng cho nó đổi nữa'
description: 'Bấm Đóng, dữ liệu bị xoá, và trong 350 ms mờ dần hộp thoại hiện ra trống trơn. Telegram Web A đóng băng props của mọi thứ đang đóng bằng một hook 24 dòng. Viết lại cho React, thêm phần bỏ qua render khi đã đóng hẳn.'
date: '2027-01-02T01:07'
series: telegram
seriesOrder: 83
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-frozen-props.png
tags: ['telegram', 'performance', 'react', 'animation', 'ux']
---

Một lỗi gần như app nào cũng có. Bấm vào một người, hộp thoại mở ra. Bấm Đóng:

```tsx
<Dialog isOpen={!!person} person={person} />   // setPerson(undefined)
```

`isOpen` thành `false`, hộp thoại bắt đầu mờ dần. Nhưng `person` cũng vừa thành `undefined`. Thế là trong suốt thời gian mờ đi, bạn nhìn thấy một hộp **trống trơn**, hoặc tên đổi thành "Không có dữ liệu", hoặc hộp co lại giữa chừng.

Nhiều người chữa bằng `setTimeout(() => setPerson(undefined), 350)`. Rồi ai đó mở lại nhanh hơn 350 ms.

> [!TIP]
> **Tóm tắt**
> - Khi đóng, dùng lại **props của lần cuối còn mở**, trừ vài thứ phải luôn mới như `isOpen`.
> - Đóng hẳn rồi thì bỏ qua render luôn: nội dung không ai thấy thì không cần đúng.
> - Ghi props cũ vào ref **sau khi commit**, không ghi trong lúc render.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-frozen-props" title="Demo tg-frozen-props" loading="lazy" style="height: 600px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-frozen-props" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgFrozenProps.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgFrozenProps.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Mở một người rồi bấm **Đóng** với tuỳ chọn *đóng chậm*. Hộp bên trái mất chữ ngay, hộp bên phải giữ nguyên cho tới khi biến mất.

## Telegram làm thế nào?

[useFrozenProps](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/hooks/useFrozenProps.ts#L1-L24) của Web A, gần như nguyên văn:

```ts
const frozenRef = useRef<T>(props);

if (!shouldFreeze) {
  frozenRef.current = props;
} else if (alwaysFreshKeys?.length) {
  // chép riêng những khoá phải luôn mới
}

return frozenRef.current;
```

Hook này nằm trong [component Modal chung](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/components/ui/Modal.tsx#L92-L117), nên hộp thoại nào của Telegram cũng được đóng băng mà người viết không phải nhớ. Ai cần khác thì bật `noFreezeOnClose`.

Nó không chỉ dành cho hộp thoại:

- [Bảng gợi ý nhắc tên](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/components/common/tooltips/MentionTooltip.tsx#L30) đóng băng khi bạn xoá dấu `@`. Không có nó thì danh sách co về 0 dòng trong lúc trượt xuống.
- [Màn hình gửi tiền](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/components/modals/wallet/WalletSendAmountScreen.tsx#L97-L108) đóng băng hai lần: một lần khi màn hình trượt đi, và một lần cho **số dư** kể từ lúc bấm gửi. Số dư tụt xuống ngay khi bạn đang nhìn thông báo thành công thì dễ hoảng.

Ví dụ cuối cho thấy điều kiện đóng băng không nhất thiết là "đang đóng". Nó là "từ lúc này, người dùng đang nhìn lại một việc đã xong".

## Cơ chế bên dưới

Một hộp thoại có ba giai đoạn, và chỉ giai đoạn đầu cần dữ liệu thật:

```mermaid
flowchart LR
  A["Mở<br/>dùng props thật"] -->|"isOpen = false"| B["Đang đóng<br/>dùng props cũ"]
  B -->|"animation xong"| C["Đóng hẳn<br/>khỏi render"]
  C -->|"isOpen = true"| A
  B -->|"isOpen = true"| A
```

Giai đoạn cuối thường bị quên. Hộp thoại luôn nằm trong cây, cha của nó render vì một tin nhắn mới, và 500 dòng thành viên đang ẩn được tính lại. Số đo trong Chromium (máy ảo 4 nhân Xeon 2,1 GHz), cha render 200 lần:

| | thời gian | hộp thoại render |
| --- | --- | --- |
| như thường | 150 ms | 200 lần |
| bỏ qua khi đóng | 4,1 ms | 0 lần |

## Viết lại

```ts title=src/lib/tgFrozenProps.ts
/**
 * Giữ nguyên nội dung của thứ đang đóng, và không render nó khi đã đóng.
 * Theo ý tưởng useFrozenProps của Telegram Web A. Viết lại từ đầu cho React.
 */
export function useFrozenProps<T extends object>(props: T, frozen: boolean, freshKeys: readonly (keyof T)[] = []): T {
  const last = useRef(props);
  // ghi sau khi commit: một lần render bị React bỏ giữa chừng không được lọt vào đây
  useLayoutEffect(() => {
    if (!frozen) last.current = props;
  });
  if (!frozen) return props;
  const kept = { ...last.current };
  for (const key of freshKeys) kept[key] = props[key];
  return kept;
}

/** Đóng ở cả lần trước lẫn lần này thì bỏ qua luôn, khỏi gọi component. */
export function memoWhileClosed<P extends { isOpen: boolean }>(Component: FunctionComponent<P>) {
  return memo(Component, (before, after) => !before.isOpen && !after.isOpen);
}
```

::: spoiler Xem toàn bộ src/lib/tgFrozenProps.ts

```ts title=src/lib/tgFrozenProps.ts
import { memo, useLayoutEffect, useRef, type FunctionComponent } from 'react';

/**
 * Giữ nguyên nội dung của thứ đang đóng, và không render nó khi đã đóng.
 * Theo ý tưởng useFrozenProps của Telegram Web A. Viết lại từ đầu cho React.
 */
export function useFrozenProps<T extends object>(props: T, frozen: boolean, freshKeys: readonly (keyof T)[] = []): T {
  const last = useRef(props);
  // ghi sau khi commit: một lần render bị React bỏ giữa chừng không được lọt vào đây
  useLayoutEffect(() => {
    if (!frozen) last.current = props;
  });
  if (!frozen) return props;
  const kept = { ...last.current };
  for (const key of freshKeys) kept[key] = props[key];
  return kept;
}

/** Đóng ở cả lần trước lẫn lần này thì bỏ qua luôn, khỏi gọi component. */
export function memoWhileClosed<P extends { isOpen: boolean }>(Component: FunctionComponent<P>) {
  return memo(Component, (before, after) => !before.isOpen && !after.isOpen);
}
```

:::

## Đi qua code

- **Ghi trong `useLayoutEffect`.** Bản gốc ghi ref ngay lúc render. Với React bản mới, một lần render có thể bị bỏ giữa chừng, và props của nó sẽ lọt vào ref dù chưa ai thấy. Ghi sau khi commit thì ref luôn là thứ đã hiện trên màn hình.
- **`freshKeys`** dành cho hàm xử lý hoặc cờ phải đúng ngay cả khi đang đóng.
- **Hàm so của `memo`** chỉ trả `true` khi đóng ở **cả hai** lần. Lần chuyển từ mở sang đóng vẫn phải render để bắt đầu animation.
- Hai hàm bổ sung cho nhau: một cho giai đoạn đang đóng, một cho giai đoạn đóng hẳn.

**Khác bản gốc:** Telegram không có `memoWhileClosed`. Hộp thoại của họ gỡ hẳn nội dung khi animation xong, nhờ `shouldRender` của [useShowTransition](https://github.com/Ajaxy/telegram-tt/blob/5ccf8da819/src/hooks/useShowTransition.ts#L170). Cách đó sạch hơn nếu việc dựng lại khi mở không quá nặng.

## Edge case và cạm bẫy

- **Chỉ đóng băng được props.** Nội dung đọc từ context hay store vẫn đổi. Đó là lý do Telegram đặt hook ở nơi **nhận** dữ liệu từ store, không phải ở trong sâu.
- **Mở người khác ngay khi đang đóng** thì `isOpen` lại là `true`, hook trả props mới luôn. Không có hẹn giờ nên không có cuộc đua nào.
- **Trình đọc màn hình.** Nội dung đang đóng vẫn nằm trong cây. Đặt `inert` hoặc `aria-hidden`, nếu không thì phím Tab còn đi vào được.
- **Giữ tham chiếu.** Ref giữ sống props cuối cùng. Nếu đó là một ảnh lớn thì bộ nhớ không được trả lại tới lần mở sau.

## Dùng trong dự án

Toast, menu chuột phải, khung chi tiết bên phải, thanh công cụ khi chọn nhiều dòng ("Đã chọn 0 mục" nháy lên lúc thoát là đúng lỗi này). Đặt hook vào component khung dùng chung một lần, đừng vá từng nơi.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgFrozenProps.test.ts
import { expect, it } from 'vitest';
import { memoWhileClosed } from './tgFrozenProps';

it('chỉ bỏ qua render khi đóng ở cả hai lần', () => {
  const Dialog = memoWhileClosed((_: { isOpen: boolean }) => null) as unknown as { compare(a: object, b: object): boolean };
  const skips = [[false, false], [false, true], [true, false], [true, true]].map(([a, b]) => Dialog.compare({ isOpen: a }, { isOpen: b }));
  expect(skips).toEqual([true, false, false, false]);
});
```

:::

Phần nhìn thấy được thì test bằng tay nhanh nhất: kéo dài animation đóng lên hai giây rồi bấm.

## So với thư viện và chuẩn web

- **Framer Motion `AnimatePresence`** giữ lại phần tử đã bị gỡ khỏi cây, với props cuối cùng của nó. Cùng kết quả, không cần hook.
- **Radix, Headless UI** giữ phần tử cho tới hết animation, nhưng **không** giữ dữ liệu. Bạn vẫn cần đóng băng.
- **`<Activity mode="hidden">`** của React 19.2 hạ ưu tiên render cho phần đang ẩn. Nó thay được `memoWhileClosed`, không thay được `useFrozenProps`.
- **CSS `@starting-style` và `transition-behavior: allow-discrete`** cho phép mờ dần rồi mới `display: none` mà không cần JavaScript. Dữ liệu bị xoá thì vẫn là dữ liệu bị xoá.

## Nguồn

Đọc từ [Telegram Web A](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da819) (giấy phép GPL-3.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (95 bài, đọc theo thứ tự).

::: spoiler Xem nhanh các bài trong phần 13 tới 15

*Phần 13: render và tính toán*

- [#82 Signal: đổi 60 lần một giây, không render lại](/blogs/telegram-signal)
- **#83 Đóng băng props của hộp thoại đang đóng** (bài này)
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
