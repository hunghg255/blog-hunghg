---
title: 'Học từ Telegram #88: Nhịp tim co giãn theo độ trễ'
description: 'Ping mỗi 30 giây thì mất mạng nửa phút sau mới biết. Ping mỗi 2 giây thì tốn pin và giết nhầm người ở mạng chậm. TDLib tính mọi khoảng chờ từ độ trễ của chính kết nối, và cho ping đi nhờ gói khác. Viết lại bằng TypeScript.'
date: '2027-01-02T01:17'
series: telegram
seriesOrder: 88
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-heartbeat.png
tags: ['telegram', 'networking', 'performance', 'websocket', 'realtime']
---

Mạng đứt nhưng WebSocket không báo gì. Đi vào thang máy, đổi từ Wi-Fi sang 4G, rút dây router: `readyState` vẫn là `OPEN`, và tin bạn gửi rơi vào khoảng không.

Cách duy nhất để biết là hỏi: gửi ping, đợi pong. Hỏi bao lâu một lần, đợi bao lâu thì thôi? Hầu hết thư viện cho hai con số cố định. Con số nào cũng sai với ai đó:

- 30 giây: người dùng nhìn "đang kết nối" giả suốt nửa phút.
- 2 giây: một người dùng qua vệ tinh, độ trễ 3 giây, bị ngắt liên tục dù mạng vẫn sống.

> [!TIP]
> **Tóm tắt**
> - Mọi khoảng chờ tính từ **độ trễ đo được**, có sàn để không quá gắt.
> - Hai mốc ping: sớm thì *được* đi nhờ gói khác, muộn thì *phải* gửi riêng. Đang chat thì gần như không tốn gói nào.
> - App chạy nền thì giãn ra hàng phút, cộng thêm một chút ngẫu nhiên.
> - Từ nền ra trước: cho kết nối cũ đúng một lượt đi về để chứng minh nó còn sống.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-heartbeat" title="Demo tg-heartbeat" loading="lazy" style="height: 420px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-heartbeat" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgHeartbeat.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgHeartbeat.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Kéo độ trễ lên 3 giây, rồi bỏ dấu *đứt mạng* để thấy kết nối chậm không bị giết nhầm.

## Telegram làm thế nào?

Cả chính sách nằm trong [vài dòng của SessionConnection.h](https://github.com/tdlib/td/blob/61f2c63ee8/td/mtproto/SessionConnection.h#L145-L163):

```cpp
double rtt() const {
  return max(2.0, raw_connection_->extra().rtt * 1.5 + 1);
}
double read_disconnect_delay() const {
  return online_flag_ ? rtt() * 3.5 : 135 + random_delay_;
}
double ping_disconnect_delay() const {
  return online_flag_ && is_main_ ? rtt() * 2.5 : 135 + random_delay_;
}
double ping_may_delay() const {
  return online_flag_ ? rtt() * 0.5 : 30 + random_delay_;
}
double ping_must_delay() const {
  return online_flag_ ? rtt() : 60 + random_delay_;
}
```

`rtt()` ở đây không phải độ trễ thật. Nó là một lượt đi về **rộng rãi**: nhân rưỡi, cộng một giây, và không dưới hai giây.

**Đi nhờ.** Mỗi lần có gói cần gửi, [flush_packet](https://github.com/tdlib/td/blob/61f2c63ee8/td/mtproto/SessionConnection.cpp#L925-L930) hỏi `may_ping()` và nhét luôn ping vào. MTProto gộp nhiều thông điệp trong một gói nên ping đi nhờ chỉ tốn vài chục byte, không tốn thêm lần đánh thức sóng nào. Chỉ khi im lặng quá `ping_must_delay` mới phải gửi riêng.

**Nhờ server canh hộ.** Ping của MTProto tên là [ping_delay_disconnect](https://github.com/tdlib/td/blob/61f2c63ee8/td/mtproto/SessionConnection.cpp#L86-L88): kèm theo một số giây, và server tự đóng kết nối nếu quá hạn mà không có ping mới. Server không phải giữ hàng nghìn kết nối ma.

**Ra khỏi nền.** [set_online](https://github.com/tdlib/td/blob/61f2c63ee8/td/mtproto/SessionConnection.cpp#L792-L810) có một mẹo gọn:

```cpp
last_pong_at_ = now - ping_disconnect_delay() + rtt();
```

Nó lùi lần pong cuối về quá khứ, sao cho hạn chót còn đúng một lượt đi về. Kết nối còn sống thì pong về kịp và mọi thứ như cũ. Chết rồi thì hai giây sau đã nối lại, trong lúc người dùng còn đang nhìn danh sách chat.

## Cơ chế bên dưới

Thay số vào công thức, khi app đang mở:

| độ trễ thật | một lượt rộng rãi | phải ping sau | coi là đứt sau |
| --- | --- | --- | --- |
| 50 ms | 2 s | 2 s | 5 s |
| 1 s | 2,5 s | 2,5 s | 6,3 s |
| 3 s | 5,5 s | 5,5 s | 13,8 s |

So với cách cứng "30 giây một ping, đợi 10 giây": trường hợp xấu nhất là 40 giây.

Ping mỗi hai giây nghe tốn. Nhưng đó là lúc app **đang mở**, màn hình sáng, sóng đã bật. Và hễ có gói khác đi qua thì ping không đi riêng. Chạy nền thì nhịp giãn ra 60 giây.

## Viết lại

```ts title=src/lib/tgHeartbeat.ts
/** Một lượt đi về "rộng rãi": mạng nhanh vẫn được ít nhất 2 giây. */
private get budget() {
  return Math.max(2, this.rtt * 1.5 + 1);
}

/** sớm hơn mốc này thì chưa cần ping */
get mayPingAfter() {
  return this.online ? this.budget * 0.5 : 30 + this.jitter;
}

/** tới mốc này mà chưa có gói nào để đi nhờ thì gửi riêng */
get mustPingAfter() {
  return this.online ? this.budget : 60 + this.jitter;
}

/** lâu hơn mốc này không có pong thì coi như đứt */
get deadAfter() {
  return this.online ? this.budget * 2.5 : 135 + this.jitter;
}

/** Gọi khi sắp gửi một gói bất kỳ. Trả true nếu nên gắn kèm ping vào gói đó. */
piggyback(now: number) {
  if (this.dead || now - this.lastPing < this.mayPingAfter) return false;
  this.lastPing = now;
  return true;
}

/** Từ nền ra trước: cho kết nối cũ đúng một lượt đi về để chứng minh nó còn sống. */
setOnline(online: boolean, now: number) {
  if (online && !this.online) {
    this.online = true;
    this.lastPong = now - this.deadAfter + this.budget;
    this.lastPing = -Infinity;
  }
  this.online = online;
  this.tick(now);
}

/** Làm việc tới hạn rồi trả về mốc cần gọi lại: một hẹn giờ là đủ. */
tick(now: number) {
  if (this.dead) return Infinity;
  if (now >= this.lastPong + this.deadAfter) {
    this.dead = true;
    this.options.onDead();
    return Infinity;
  }
  if (now >= this.lastPing + this.mustPingAfter) {
    this.lastPing = now;
    this.options.sendPing();
  }
  return Math.min(this.lastPong + this.deadAfter, this.lastPing + this.mustPingAfter);
}
```

::: spoiler Xem toàn bộ src/lib/tgHeartbeat.ts

```ts title=src/lib/tgHeartbeat.ts
/**
 * Nhịp tim co giãn theo độ trễ của chính kết nối, và ưu tiên đi nhờ gói khác.
 * Theo ý tưởng SessionConnection của TDLib (td/mtproto/SessionConnection). Viết lại từ đầu. Đơn vị: giây.
 */
export interface HeartbeatOptions {
  /** gửi riêng một ping */
  sendPing(): void;
  /** kết nối coi như đã chết */
  onDead(): void;
  rtt: number;
  online?: boolean;
  /** 0..1, để nghìn máy không ping cùng lúc khi chạy nền */
  random?: () => number;
}

export class Heartbeat {
  private lastPing = -Infinity;
  private lastPong: number;
  private jitter: number;
  rtt: number;
  online: boolean;
  dead = false;

  constructor(
    private options: HeartbeatOptions,
    now: number,
  ) {
    this.rtt = options.rtt;
    this.online = options.online ?? true;
    this.jitter = (options.random ?? Math.random)() * 5;
    this.lastPong = now;
  }

  /** Một lượt đi về "rộng rãi": mạng nhanh vẫn được ít nhất 2 giây. */
  private get budget() {
    return Math.max(2, this.rtt * 1.5 + 1);
  }
  /** sớm hơn mốc này thì chưa cần ping */
  get mayPingAfter() {
    return this.online ? this.budget * 0.5 : 30 + this.jitter;
  }
  /** tới mốc này mà chưa có gói nào để đi nhờ thì gửi riêng */
  get mustPingAfter() {
    return this.online ? this.budget : 60 + this.jitter;
  }
  /** lâu hơn mốc này không có pong thì coi như đứt */
  get deadAfter() {
    return this.online ? this.budget * 2.5 : 135 + this.jitter;
  }

  /** Gọi khi sắp gửi một gói bất kỳ. Trả true nếu nên gắn kèm ping vào gói đó. */
  piggyback(now: number) {
    if (this.dead || now - this.lastPing < this.mayPingAfter) return false;
    this.lastPing = now;
    return true;
  }

  pong(now: number) {
    this.lastPong = now;
    this.rtt = now - this.lastPing;
  }

  /** Từ nền ra trước: cho kết nối cũ đúng một lượt đi về để chứng minh nó còn sống. */
  setOnline(online: boolean, now: number) {
    if (online && !this.online) {
      this.online = true;
      this.lastPong = now - this.deadAfter + this.budget;
      this.lastPing = -Infinity;
    }
    this.online = online;
    this.tick(now);
  }

  /** Làm việc tới hạn rồi trả về mốc cần gọi lại: một hẹn giờ là đủ. */
  tick(now: number) {
    if (this.dead) return Infinity;
    if (now >= this.lastPong + this.deadAfter) {
      this.dead = true;
      this.options.onDead();
      return Infinity;
    }
    if (now >= this.lastPing + this.mustPingAfter) {
      this.lastPing = now;
      this.options.sendPing();
    }
    return Math.min(this.lastPong + this.deadAfter, this.lastPing + this.mustPingAfter);
  }
}
```

:::

## Đi qua code

- **Không có `setInterval`.** `tick` làm việc tới hạn rồi trả về mốc tiếp theo. Nơi gọi đặt một `setTimeout`, hoặc đưa vào [heap hẹn giờ chung](/blogs/telegram-timer-heap). Nhờ vậy cũng test được bằng đồng hồ ảo.
- **`now` truyền từ ngoài vào.** Dùng `performance.now() / 1000`, đừng dùng `Date.now()`: người dùng chỉnh giờ máy là mọi kết nối chết cùng lúc.
- **Mốc chết tính từ pong cuối**, không phải từ ping cuối. Gửi ping liên tục vào một đường đứt không được phép kéo dài sự sống của nó.
- **`jitter`** giữ cho nghìn máy không cùng ping sau khi server khởi động lại.

**Khác bản gốc:** TDLib đo độ trễ một lần lúc nối. Bản này cập nhật theo mỗi pong, nên đổi từ Wi-Fi sang 4G thì nhịp tự giãn. Nó bỏ mốc "không đọc được gì" (`read_disconnect_delay`) cho gọn.

## Edge case và cạm bẫy

- **Tab ẩn bị bóp hẹn giờ.** Tab ẩn được vài phút thì Chrome chỉ cho `setTimeout` chạy mỗi phút một lần. Khi chạy lại, `now` đã nhảy qua cả mốc chết. Nghe `visibilitychange` và gọi `setOnline(false)` trước khi điều đó xảy ra.
- **Máy ngủ rồi dậy** thì đồng hồ nhảy vài giờ. Đây chính là trường hợp `setOnline(true)` cần xử lý, đừng kết luận chết ngay.
- **Luồng chính bị treo 6 giây** cũng làm trễ pong. Xử lý hết tin đang chờ trong hàng đợi trước khi gọi `tick`, như TDLib đọc socket xong mới xét hạn.
- **Sự kiện `offline` của trình duyệt** tới ngay khi mất card mạng. Coi nó là lý do ping luôn, không phải bằng chứng đã đứt.

## Dùng trong dự án

Với WebSocket thì ping là một tin ứng dụng, vì JavaScript không gửi được khung ping chuẩn:

```ts
const now = () => performance.now() / 1000;
const beat = new Heartbeat({ rtt: 0.5, sendPing: () => ws.send('{"t":"ping"}'), onDead: reconnect }, now());
const send = (message: object) => ws.send(JSON.stringify(beat.piggyback(now()) ? { ...message, ping: 1 } : message));
```

Server cũng cần một mốc đóng kết nối câm. Dài hơn phía client một chút, để client luôn là bên phát hiện trước.

## Kiểm thử

Chạy một nghìn giây trên đồng hồ ảo mất vài mili giây, nên thử được cả mạng vệ tinh lẫn chế độ nền.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgHeartbeat.test.ts
import { expect, it } from 'vitest';
import { Heartbeat } from './tgHeartbeat';

/** Chạy tới khi chết, mạng đứt ở `cut`. Trả về [lúc phát hiện, số ping riêng]. */
function simulate(rtt: number, cut: number, online = true, traffic = Infinity) {
  let pings = 0;
  const inbox: number[] = [];
  const beat = new Heartbeat({ rtt, online, random: () => 0, onDead() {}, sendPing: () => void (pings++, now < cut && inbox.push(now + rtt)) }, 0);
  let now = 0;
  let nextTraffic = traffic;
  while (!beat.dead && now < 1000) {
    if (inbox.length && inbox[0] <= now) beat.pong(inbox.shift()!);
    if (now >= nextTraffic) {
      if (beat.piggyback(now) && now < cut) inbox.push(now + rtt);
      nextTraffic += traffic;
    }
    beat.tick(now);
    now = Math.round((now + 0.05) * 100) / 100;
  }
  return [now, pings] as const;
}

it('mạng nhanh phát hiện đứt trong vài giây, mạng chậm được chờ lâu hơn', () => {
  const [fast] = simulate(0.05, 60);
  const [slow] = simulate(3, 60);
  expect(fast - 60).toBeLessThan(5.1);
  expect(slow - 60).toBeLessThan(14);
  expect(slow > fast).toBe(true);
});

it('mạng chậm mà vẫn sống thì không bị giết nhầm', () => {
  expect(simulate(3, Infinity)[0]).toBe(1000);
  expect(simulate(0.05, Infinity)[0]).toBe(1000);
});

it('có gói khác đi qua đều đặn thì không tốn ping riêng nào sau ping đầu', () => {
  expect(simulate(0.05, Infinity, true, 1.2)[1]).toBe(1);
});

it('chạy nền thì thưa hơn hẳn', () => {
  expect(simulate(0.05, Infinity, false)[1]).toBe(17);
});

it('từ nền ra trước: kết nối đã chết bị phát hiện sau đúng một lượt đi về', () => {
  const beat = new Heartbeat({ rtt: 0.05, online: false, random: () => 0, onDead() {}, sendPing() {} }, 0);
  beat.tick(0);
  beat.setOnline(true, 100);
  expect(beat.dead).toBe(false);
  beat.tick(102.1);
  expect(beat.dead).toBe(true);
});
```

:::

## So với thư viện và chuẩn web

- **Socket.IO** dùng hai số cố định: 25 giây một ping, 20 giây đợi. Chỉnh được, nhưng vẫn là một cặp số cho mọi người.
- **TCP keepalive** mặc định trên Linux bắt đầu sau hai giờ. Nó sinh ra cho việc khác.
- **QUIC và WebTransport** đo độ trễ liên tục trong giao thức và tự tính hạn theo đó, cùng tinh thần với bài này.
- **[Facebook #209](/blogs/facebook-mqtt-connect-diagnosis)** bàn về việc sau khi đã biết là hỏng: hỏng ở bước nào.

## Nguồn

Đọc từ [TDLib](https://github.com/tdlib/td/tree/61f2c63ee8) (giấy phép Boost 1.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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

- [#87 Đua kết nối nhưng biết chờ đường tốt hơn](/blogs/telegram-connection-race)
- **#88 Nhịp tim co giãn theo độ trễ** (bài này)
- [#89 Mốc liền mạch: việc xong lộn xộn vẫn an toàn](/blogs/telegram-prefix-commit)
- [#90 Nhớ những mẩu đã mở được file](/blogs/telegram-startup-parts)

*Phần 15: đồ hoạ và tương tác*

- [#91 Kính lỏng trong một shader](/blogs/telegram-liquid-glass)
- [#92 Nhận ra hình vẽ tay không cần máy học](/blogs/telegram-unistroke)
- [#93 Làm rõ ảnh tối theo 16 ô](/blogs/telegram-clahe)
- [#94 Trích dẫn bám chỗ cũ khi tin bị sửa](/blogs/telegram-quote-anchor)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
