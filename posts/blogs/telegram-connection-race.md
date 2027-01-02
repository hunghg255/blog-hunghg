---
title: 'Học từ Telegram #87: Đua kết nối, nhưng chờ kẻ tốt hơn thêm hai giây'
description: 'Mở nhiều đường tới server cùng lúc rồi lấy đường nào xong trước nghe hợp lý, cho tới khi đường chậm chạp nhất luôn thắng. Telegram Desktop cho đường tốt hơn thêm một khoảng chờ. Viết lại bằng TypeScript, sửa một chỗ chờ thừa.'
date: '2027-01-02T01:15'
series: telegram
seriesOrder: 87
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-connection-race.png
tags: ['telegram', 'networking', 'performance', 'concurrency', 'websocket']
---

Bạn có hai cách nối tới server: WebSocket nhanh và hai chiều, và HTTP long-poll chậm hơn nhưng đi lọt qua mọi proxy. Làm sao chọn?

Thử lần lượt thì người ở mạng xấu phải đợi WebSocket hết giờ rồi mới được dùng HTTP. Thử cùng lúc và lấy kẻ về trước (`Promise.any`) thì có một trò đùa: HTTP thường dùng lại được kết nối trang đã mở sẵn, còn WebSocket phải bắt tay lại từ đầu. Đường **kém hơn** gần như luôn thắng, và bạn dùng nó cả ngày.

> [!TIP]
> **Tóm tắt**
> - Mở mọi đường cùng lúc, mỗi đường có một mức ưu tiên.
> - Đường ưu tiên cao nhất xong thì dùng ngay.
> - Đường kém xong trước thì **giữ lại** và chờ thêm một khoảng. Trong lúc đó có đường tốt hơn thì đổi.
> - Hết khoảng chờ, hoặc đường tốt hơn hỏng, thì dùng cái đang giữ.
> - Mọi kết nối thừa phải được đóng, kể cả cái về muộn.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-connection-race" title="Demo tg-connection-race" loading="lazy" style="height: 420px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-connection-race" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgConnectionRace.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgConnectionRace.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Kết nối** với ba mức chờ khác nhau. Rồi đánh dấu TCP là *hỏng* và xem nó thôi chờ ngay.

## Telegram làm thế nào?

[Telegram Desktop cho mỗi đường một số điểm](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/mtproto/session_private.cpp#L244-L246):

```cpp
const auto priority = (qthelp::is_ipv6(ip) ? (OptionPreferIPv6.value() ? 2 : 0) : 1)
  + (protocol == DcOptions::Variants::Tcp ? 1 : 0)
  + (protocolSecret.empty() ? 0 : 1);
```

Rồi mở tất cả. Khi một đường nối được, [onConnected](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/mtproto/session_private.cpp#L2580-L2597) hỏi: còn ai điểm cao hơn đang cố không?

```cpp
if (j != end(_testConnections)) {
  _waitForBetterTimer.callOnce(kWaitForBetterTimeout);
} else {
  useTestConnection(*i, learned);
}
```

[kWaitForBetterTimeout](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/mtproto/session_private.cpp#L35) là 2.000 ms. Hết giờ, [confirmBestConnection](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/mtproto/session_private.cpp#L2612-L2633) lấy đường điểm cao nhất trong số đã nối.

### Mốc bỏ cuộc được học lại

Chờ bao lâu thì coi như không đường nào nối được? Bắt đầu từ một giây. Nhưng mỗi lần nối được, nó [ghi lại thời gian vừa mất](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/mtproto/session_private.cpp#L2565-L2578), cộng thêm 25%, làm tròn lên 1, 2, 4 hoặc 8 giây, và dùng làm mốc cho lần sau. Người ở mạng chậm chỉ bị cắt oan một lần.

### Một chỗ chờ thừa

Đọc [onDisconnected và confirmBestConnection](https://github.com/telegramdesktop/tdesktop/blob/2955f0e9e3/Telegram/SourceFiles/mtproto/session_private.cpp#L2600-L2625) cạnh nhau thì thấy: khi đường tốt hơn **hỏng hẳn**, code gọi `confirmBestConnection`, và hàm này thoát ra nếu đồng hồ chờ còn chạy. Tức là không còn ai tốt hơn để chờ, mà vẫn chờ cho hết hai giây. Trong demo và bản viết lại, tôi bỏ khoảng chờ đó.

## Cơ chế bên dưới

```mermaid
sequenceDiagram
  participant A as App
  participant H as HTTP (1 điểm)
  participant T as TCP (2 điểm)
  A->>H: mở
  A->>T: mở
  H-->>A: nối được, 700 ms
  Note over A: giữ HTTP, chờ thêm tối đa 2 giây
  T-->>A: nối được, 1.400 ms
  Note over A: dùng TCP
  A->>H: đóng
```

Khoảng chờ là một phép đổi: người dùng đợi thêm một lần lúc mở app, để cả phiên sau đó được đi đường tốt. Kết nối sống càng lâu thì càng đáng chờ. Với một request đơn lẻ thì không đáng một mili giây nào.

## Viết lại

```ts title=src/lib/tgConnectionRace.ts
export function raceRoutes<T>(routes: Route<T>[], { grace, timeout, close }: RaceOptions<T>) {
  return new Promise<{ route: Route<T>; connection: T }>((resolve, reject) => {
    const abort = new AbortController();
    const pending = new Set(routes);
    let best: { route: Route<T>; connection: T } | undefined;
    let graceTimer: ReturnType<typeof setTimeout> | undefined;
    let done = false;

    const finish = (error?: Error) => {
      done = true;
      clearTimeout(graceTimer);
      clearTimeout(deadline);
      abort.abort();
      if (best) resolve(best);
      else reject(error ?? new Error('mọi đường đều hỏng'));
    };
    const deadline = setTimeout(() => finish(new Error(`không đường nào xong trong ${timeout} ms`)), timeout);

    /** Chạy lại sau mỗi lần có đường xong hoặc hỏng. */
    const settle = () => {
      const canImprove = [...pending].some((route) => !best || route.priority > best.route.priority);
      if (!canImprove) finish();
      else if (best) graceTimer ??= setTimeout(finish, grace);
    };

    if (!routes.length) finish();
    for (const route of routes) {
      route.connect(abort.signal).then(
        (connection) => {
          if (done) return close(connection); // về muộn: đóng ngay, đừng để treo
          pending.delete(route);
          if (!best || route.priority > best.route.priority) {
            if (best) close(best.connection);
            best = { route, connection };
          } else close(connection);
          settle();
        },
        () => {
          if (done) return;
          pending.delete(route);
          settle();
        },
      );
    }
  });
}

/** Mốc bỏ cuộc cho lần sau, học từ lần vừa xong: dư 25%, làm tròn lên 1, 2, 4 hoặc 8 giây. */
export function learnTimeout(took: number, min = 1000, max = 8000) {
  let next = min;
  while (next < took * 1.25 && next < max) next *= 2;
  return next;
}
```

::: spoiler Xem toàn bộ src/lib/tgConnectionRace.ts

```ts title=src/lib/tgConnectionRace.ts
/**
 * Mở nhiều đường kết nối cùng lúc, nhưng khi đường kém hơn xong trước thì chờ đường tốt hơn thêm một chút.
 * Theo ý tưởng SessionPrivate của Telegram Desktop (mtproto/session_private.cpp). Viết lại từ đầu.
 */
export interface Route<T> {
  name: string;
  /** lớn hơn là tốt hơn */
  priority: number;
  connect(signal: AbortSignal): Promise<T>;
}

export interface RaceOptions<T> {
  /** chờ đường tốt hơn thêm bao lâu, tính từ lúc đường đầu tiên xong */
  grace: number;
  /** quá mốc này mà chưa đường nào xong thì bỏ */
  timeout: number;
  /** đóng những kết nối mở được nhưng không dùng */
  close(connection: T): void;
}

export function raceRoutes<T>(routes: Route<T>[], { grace, timeout, close }: RaceOptions<T>) {
  return new Promise<{ route: Route<T>; connection: T }>((resolve, reject) => {
    const abort = new AbortController();
    const pending = new Set(routes);
    let best: { route: Route<T>; connection: T } | undefined;
    let graceTimer: ReturnType<typeof setTimeout> | undefined;
    let done = false;

    const finish = (error?: Error) => {
      done = true;
      clearTimeout(graceTimer);
      clearTimeout(deadline);
      abort.abort();
      if (best) resolve(best);
      else reject(error ?? new Error('mọi đường đều hỏng'));
    };
    const deadline = setTimeout(() => finish(new Error(`không đường nào xong trong ${timeout} ms`)), timeout);

    /** Chạy lại sau mỗi lần có đường xong hoặc hỏng. */
    const settle = () => {
      const canImprove = [...pending].some((route) => !best || route.priority > best.route.priority);
      if (!canImprove) finish();
      else if (best) graceTimer ??= setTimeout(finish, grace);
    };

    if (!routes.length) finish();
    for (const route of routes) {
      route.connect(abort.signal).then(
        (connection) => {
          if (done) return close(connection); // về muộn: đóng ngay, đừng để treo
          pending.delete(route);
          if (!best || route.priority > best.route.priority) {
            if (best) close(best.connection);
            best = { route, connection };
          } else close(connection);
          settle();
        },
        () => {
          if (done) return;
          pending.delete(route);
          settle();
        },
      );
    }
  });
}

/** Mốc bỏ cuộc cho lần sau, học từ lần vừa xong: dư 25%, làm tròn lên 1, 2, 4 hoặc 8 giây. */
export function learnTimeout(took: number, min = 1000, max = 8000) {
  let next = min;
  while (next < took * 1.25 && next < max) next *= 2;
  return next;
}
```

:::

## Đi qua code

- **`canImprove`** gom cả ba luật vào một câu hỏi: trong số đang chờ, có ai hơn được cái đang giữ không? Không còn ai thì xong, dù vì đã có kẻ tốt nhất hay vì kẻ tốt nhất đã hỏng.
- **`graceTimer ??=`** chỉ đặt đồng hồ một lần. Bản gốc đặt lại mỗi khi có thêm một đường nối được, nên ba đường lần lượt về có thể cộng dồn khoảng chờ.
- **`close(connection)` ở ba chỗ:** kẻ bị thay, kẻ kém hơn cái đang giữ, và kẻ về sau khi cuộc đua đã xong. Chỗ thứ ba hay bị quên nhất. Một WebSocket mồ côi vẫn chiếm một suất trên server.
- **`AbortController`** báo cho các đường còn lại dừng sớm. Nó chỉ là lời nhắc, nên vẫn cần `close` cho kẻ không kịp nghe.

**Khác bản gốc:** ưu tiên do nơi gọi truyền vào. Telegram còn thử nhiều địa chỉ và cổng cho mỗi giao thức.

## Edge case và cạm bẫy

- **Nối được chưa chắc dùng được.** Cổng đăng nhập Wi-Fi khách sạn nhận kết nối của bất cứ ai. Chỉ coi là xong sau khi trao đổi được một gói thật. Telegram gửi một yêu cầu kiểm tra trước khi báo `connected`.
- **Server chịu tải gấp đôi** lúc mọi người cùng mở app. Khởi động đường dự phòng trễ 200 tới 300 ms là đủ giảm gần hết.
- **Nhớ kẻ thắng lần trước** và thử nó trước. Nhưng thỉnh thoảng phải đua lại, không thì một lần rớt mạng sẽ giữ người dùng ở đường kém mãi.

## Dùng trong dự án

WebSocket với SSE, WebTransport với WebSocket, CDN gần với CDN dự phòng, WebRTC nối thẳng với đi qua máy chủ trung chuyển. Mẫu chung: hai lựa chọn khác nhau về **chất lượng lâu dài**, và kẻ kém hơn thường xong trước.

```ts
const { connection } = await raceRoutes([ws, longPoll], { grace: 1500, timeout: 8000, close: (c) => c.close() });
```

## Kiểm thử

Kết nối giả bằng `setTimeout`, và kiểm cả danh sách bị đóng.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgConnectionRace.test.ts
import { expect, it } from 'vitest';
import { learnTimeout, raceRoutes, type Route } from './tgConnectionRace';

let closed: string[] = [];
const route = (name: string, priority: number, ms: number, ok = true): Route<string> => ({
  name,
  priority,
  connect: () => new Promise((resolve, reject) => setTimeout(() => (ok ? resolve(name) : reject(new Error(name))), ms)),
});
const race = async (...routes: Route<string>[]) => {
  const mine: string[] = (closed = []);
  const start = performance.now();
  const { connection } = await raceRoutes(routes, { grace: 60, timeout: 400, close: (name) => void mine.push(name) });
  return [connection, Math.round((performance.now() - start) / 30) * 30] as const;
};

it('đường tốt nhất xong trước thì dùng ngay', async () => {
  expect(await race(route('http', 1, 90), route('tcp', 2, 30))).toEqual(['tcp', 30]);
});

it('đường kém xong trước thì chờ thêm, và đổi sang đường tốt nếu kịp', async () => {
  expect((await race(route('http', 1, 30), route('tcp', 2, 60)))[0]).toBe('tcp');
  expect(closed).toEqual(['http']);
});

it('hết thời gian chờ thêm thì dùng đường đang có, đường về muộn bị đóng', async () => {
  expect(await race(route('http', 1, 30), route('tcp', 2, 200))).toEqual(['http', 90]);
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(closed).toEqual(['tcp']);
});

it('đường tốt hỏng thì thôi chờ ngay', async () => {
  expect((await race(route('http', 1, 30), route('tcp', 2, 45, false)))[1]).toBeLessThan(90);
});

it('mọi đường hỏng hoặc quá giờ thì báo lỗi', async () => {
  await expect(race(route('a', 1, 10, false), route('b', 2, 20, false))).rejects.toThrow('mọi đường đều hỏng');
  await expect(race(route('a', 1, 900))).rejects.toThrow('không đường nào xong');
});

it('học mốc bỏ cuộc theo bậc 1, 2, 4, 8 giây', () => {
  expect([100, 900, 1600, 3000, 60000].map((ms) => learnTimeout(ms))).toEqual([1000, 2000, 2000, 4000, 8000]);
});
```

:::

## So với thư viện và chuẩn web

- **Happy Eyeballs (RFC 8305)** là bản trình duyệt dùng cho IPv6 và IPv4. Nó cho đường ưu tiên đi **trước** khoảng 250 ms, thay vì cho đường kém chờ **sau**. Nối được là dùng luôn.
- **ICE trong WebRTC** cũng chấm điểm ứng viên và có thể đổi sang đường tốt hơn giữa cuộc gọi.
- **`Promise.any`** là cuộc đua không biết chờ, và không đóng giúp bạn kẻ thua.

## Nguồn

Đọc từ [Telegram Desktop](https://github.com/telegramdesktop/tdesktop/tree/2955f0e9e3) (giấy phép GPL-3.0 kèm ngoại lệ OpenSSL), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (95 bài, đọc theo thứ tự).

::: spoiler Xem nhanh các bài trong phần 13 tới 15

*Phần 13: render và tính toán*

- [#82 Signal: đổi 60 lần một giây, không render lại](/blogs/telegram-signal)
- [#83 Đóng băng props của hộp thoại đang đóng](/blogs/telegram-frozen-props)
- [#84 Đo trước rồi ghi vào đúng một vùng nhớ](/blogs/telegram-exact-write)
- [#85 Tìm link bắt đầu từ dấu chấm](/blogs/telegram-link-scan)
- [#86 Danh sách sống không truy vấn lại](/blogs/telegram-live-view)

*Phần 14: mạng*

- **#87 Đua kết nối nhưng biết chờ đường tốt hơn** (bài này)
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
