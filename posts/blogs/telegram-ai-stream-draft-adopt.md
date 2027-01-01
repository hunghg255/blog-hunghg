---
title: 'Học từ Telegram #37: AI đang viết dở thì tin thật tới'
description: 'Bong bóng nháp của câu trả lời AI trở thành tin thật thay vì bị xoá rồi thêm lại. Ghép bằng đoạn đầu trùng dài nhất, và chặn cập nhật tới muộn sau khi bấm Dừng.'
date: '2027-01-01T08:24'
series: telegram
seriesOrder: 37
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-stream-drafts.png
tags: ['telegram', 'ai', 'streaming', 'react', 'realtime']
---

Chat với AI giờ ở đâu cũng hiện chữ dần dần. Phần đó ai cũng làm được: nhận một mẩu, nối vào bong bóng. Chỗ khó nằm ở **giây cuối cùng**. Tin nhắn thật được lưu trên server, có id thật, và gửi về như một tin bình thường. Lúc này trên màn hình có hai thứ nói cùng một nội dung: bong bóng nháp đang viết dở, và tin thật vừa tới.

Xoá nháp rồi thêm tin thật thì danh sách nhảy, hiệu ứng hiện ra chạy lại, chữ người dùng đang bôi đen mất. Telegram Web K làm cho bong bóng nháp **trở thành** tin thật, và gọi việc đó là "nhận nuôi" (adopt).

> [!TIP]
> **Tóm tắt**
> - Tin thật không nói nó thuộc luồng nào, nên phải **đoán bằng nội dung**: bản nháp nào có đoạn đầu trùng dài nhất thì là nó.
> - Khoá dùng để vẽ (`key`) giữ nguyên từ nháp sang tin thật, nên component không bị gắn lại.
> - Luồng đã dừng hoặc đã xong được ghi sổ, để cập nhật **tới muộn** không dựng bong bóng sống lại.
> - Nháp có hạn. Bot chết giữa chừng thì bong bóng tự biến mất thay vì nhấp nháy mãi.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-stream-drafts" title="Demo tg-stream-drafts" loading="lazy" style="height: 740px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-stream-drafts" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgStreamDrafts.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgStreamDrafts.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Bấm **Hỏi cách nấu phở** và nhìn lúc câu trả lời xong: bong bóng chỉ dài thêm vài chữ. Bỏ chọn **Nhận lại bong bóng nháp** rồi hỏi lại: nó biến mất và bật ra lần nữa, ô "lần bong bóng bị gắn mới" tăng thêm. Thử cả nút **Dừng**: cập nhật tới sau đó bị bỏ qua.

## Telegram làm thế nào?

### Một sổ nháp nhỏ, tách hẳn khỏi kho tin

[`streamedMessageDrafts.ts`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/appManagers/utils/messages/streamedMessageDrafts.ts#L66-L69) giữ ba bảng: nháp đang viết, luồng đã xong, luồng đã bị dừng. Nháp có `tempId` để vẽ như một tin thường, và `revision` chỉ tăng khi nội dung thật sự đổi, nên gói tin lặp lại không gây vẽ lại.

### Chọn nháp nào để nhận?

[`chooseStreamedMessageDraftForFinal`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/appManagers/utils/messages/streamedMessageDrafts.ts#L296-L357) chỉ xét nháp cùng cuộc trò chuyện, cùng chủ đề, cùng người gửi. Trong số đó, lấy bản có **đoạn đầu trùng dài nhất** với tin thật; bằng nhau thì lấy bản mới hơn.

Nếu không bản nào trùng chữ nào thì sao? AI đôi khi viết lại toàn bộ câu trả lời ở bước cuối. Lúc đó có phương án dự phòng là lấy nháp mới nhất, nhưng có điều kiện. Comment ở [`appMessagesManager.ts`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/appManagers/appMessagesManager.ts#L16925-L16944) giải thích: trong chat riêng với bot, tin nào của bot cũng là câu trả lời, nên đoán vậy là an toàn. Trong nhóm thì không.

### Bấm Dừng, và gói tin đang bay

Người dùng bấm Dừng, client xoá nháp. Nhưng một cập nhật đã rời server trước đó 200ms vẫn đang trên đường. Nó tới, không thấy nháp, liền tạo nháp mới: bong bóng vừa tắt lại mọc lên. [`isStopped`](https://github.com/morethanwords/tweb/blob/1ae8c3d000/src/lib/appManagers/utils/messages/streamedMessageDrafts.ts#L222-L237) chặn việc này bằng một sổ ghi luồng đã dừng, mỗi dòng có hạn để sổ không phình mãi.

## Cơ chế: vì sao `key` quyết định tất cả

React (và mọi thư viện dựng giao diện theo danh sách) nhận ra phần tử nhờ `key`:

```mermaid
flowchart TD
  subgraph A["Đổi key"]
    A1["key=draft-1"] -->|"gỡ: mất DOM, mất trạng thái"| A2["key=msg-1003, gắn mới"]
  end
  subgraph B["Giữ key"]
    B1["key=draft-1, đang viết"] -->|"chỉ cập nhật prop"| B2["key=draft-1, tin 1003"]
  end
```

Nên câu hỏi "làm sao cho mượt" thật ra là "ai giữ khoá vẽ". Câu trả lời: khoá vẽ **không phải** là id của tin. Nó sinh ra lúc bong bóng xuất hiện lần đầu, và id thật chỉ là một trường dữ liệu đến sau. [Bài #1](/blogs/telegram-optimistic-send) cũng gặp đúng việc này khi id tạm được thay bằng id thật.

## Viết lại

```ts title=src/lib/tgStreamDrafts.ts
export class StreamDrafts {
  private drafts = new Map<string, StreamDraft>();
  /** luồng đã kết thúc hoặc bị người dùng dừng: cập nhật tới muộn phải bị bỏ */
  private closed = new Map<string, number>();
  private nextKey = 1;

  constructor(private ttlMs = 30_000) {}

  /** Một lần cập nhật từ server. Trả về undefined nếu luồng này đã đóng. */
  update(chatId: string, streamId: string, text: string, now: number): StreamDraft | undefined {
    this.expire(now);
    if (this.closed.has(streamId)) return undefined;
    const previous = this.drafts.get(streamId);
    const draft: StreamDraft = {
      streamId,
      chatId,
      key: previous?.key ?? `draft-${this.nextKey++}`,
      text,
      updatedAt: now,
      expiresAt: now + this.ttlMs,
    };
    this.drafts.set(streamId, draft);
    return draft;
  }

  /**
   * Tin thật tới: tìm bản nháp mà nó viết tiếp. Ưu tiên streamId, rồi tới bản có đoạn đầu trùng dài nhất.
   * Trùng bằng nhau thì lấy bản mới cập nhật hơn. Không trùng chữ nào thì coi là tin khác.
   */
  adopt(message: FinalMessage, now: number): StreamDraft | undefined {
    this.expire(now);
    let best: StreamDraft | undefined;
    let bestPrefix = 0;
    for (const draft of this.drafts.values()) {
      if (draft.chatId !== message.chatId) continue;
      if (message.streamId !== undefined && draft.streamId === message.streamId) {
        best = draft;
        break;
      }
      const prefix = commonPrefixLength(draft.text, message.text);
      if (prefix > bestPrefix || (prefix > 0 && prefix === bestPrefix && best && draft.updatedAt > best.updatedAt)) {
        best = draft;
        bestPrefix = prefix;
      }
    }
    if (best) this.close(best.streamId, now);
    return best;
  }

  /** Người dùng bấm Dừng. Cập nhật đang bay trên mạng không được làm bong bóng sống lại. */
  stop(streamId: string, now: number) {
    const draft = this.drafts.get(streamId);
    this.close(streamId, now);
    return draft;
  }

  list(chatId: string, now: number) {
    this.expire(now);
    return [...this.drafts.values()].filter((draft) => draft.chatId === chatId);
  }

  private close(streamId: string, now: number) {
    this.drafts.delete(streamId);
    this.closed.set(streamId, now + this.ttlMs);
  }

  /** Bot chết giữa chừng thì nháp tự biến mất, và sổ "đã đóng" cũng không phình mãi. */
  private expire(now: number) {
    for (const [id, draft] of this.drafts) if (draft.expiresAt <= now) this.drafts.delete(id);
    for (const [id, expiresAt] of this.closed) if (expiresAt <= now) this.closed.delete(id);
  }
}
```

::: spoiler Xem toàn bộ src/lib/tgStreamDrafts.ts

```ts title=src/lib/tgStreamDrafts.ts
/**
 * Bong bóng chat đang được AI viết dần, và lúc tin thật tới thì nhận lại đúng bong bóng đó thay vì xoá rồi thêm.
 * Theo ý tưởng của Telegram Web K (lib/appManagers/utils/messages/streamedMessageDrafts.ts). Viết lại từ đầu, rút gọn.
 */
export interface StreamDraft {
  /** id của luồng, do bên gửi đặt, giống nhau qua mọi lần cập nhật */
  streamId: string;
  chatId: string;
  /** khoá để vẽ. Không đổi từ lúc hiện tới khi thành tin thật, nên component không bị gắn lại */
  key: string;
  text: string;
  updatedAt: number;
  expiresAt: number;
}

export interface FinalMessage {
  id: number;
  chatId: string;
  text: string;
  /** server có nói tin này thuộc luồng nào không. Thường là không, nên phải đoán bằng nội dung */
  streamId?: string;
}

export function commonPrefixLength(a: string, b: string) {
  const max = Math.min(a.length, b.length);
  let length = 0;
  while (length < max && a[length] === b[length]) length++;
  return length;
}

export class StreamDrafts {
  private drafts = new Map<string, StreamDraft>();
  /** luồng đã kết thúc hoặc bị người dùng dừng: cập nhật tới muộn phải bị bỏ */
  private closed = new Map<string, number>();
  private nextKey = 1;

  constructor(private ttlMs = 30_000) {}

  /** Một lần cập nhật từ server. Trả về undefined nếu luồng này đã đóng. */
  update(chatId: string, streamId: string, text: string, now: number): StreamDraft | undefined {
    this.expire(now);
    if (this.closed.has(streamId)) return undefined;
    const previous = this.drafts.get(streamId);
    const draft: StreamDraft = {
      streamId,
      chatId,
      key: previous?.key ?? `draft-${this.nextKey++}`,
      text,
      updatedAt: now,
      expiresAt: now + this.ttlMs,
    };
    this.drafts.set(streamId, draft);
    return draft;
  }

  /**
   * Tin thật tới: tìm bản nháp mà nó viết tiếp. Ưu tiên streamId, rồi tới bản có đoạn đầu trùng dài nhất.
   * Trùng bằng nhau thì lấy bản mới cập nhật hơn. Không trùng chữ nào thì coi là tin khác.
   */
  adopt(message: FinalMessage, now: number): StreamDraft | undefined {
    this.expire(now);
    let best: StreamDraft | undefined;
    let bestPrefix = 0;
    for (const draft of this.drafts.values()) {
      if (draft.chatId !== message.chatId) continue;
      if (message.streamId !== undefined && draft.streamId === message.streamId) {
        best = draft;
        break;
      }
      const prefix = commonPrefixLength(draft.text, message.text);
      if (prefix > bestPrefix || (prefix > 0 && prefix === bestPrefix && best && draft.updatedAt > best.updatedAt)) {
        best = draft;
        bestPrefix = prefix;
      }
    }
    if (best) this.close(best.streamId, now);
    return best;
  }

  /** Người dùng bấm Dừng. Cập nhật đang bay trên mạng không được làm bong bóng sống lại. */
  stop(streamId: string, now: number) {
    const draft = this.drafts.get(streamId);
    this.close(streamId, now);
    return draft;
  }

  list(chatId: string, now: number) {
    this.expire(now);
    return [...this.drafts.values()].filter((draft) => draft.chatId === chatId);
  }

  private close(streamId: string, now: number) {
    this.drafts.delete(streamId);
    this.closed.set(streamId, now + this.ttlMs);
  }

  /** Bot chết giữa chừng thì nháp tự biến mất, và sổ "đã đóng" cũng không phình mãi. */
  private expire(now: number) {
    for (const [id, draft] of this.drafts) if (draft.expiresAt <= now) this.drafts.delete(id);
    for (const [id, expiresAt] of this.closed) if (expiresAt <= now) this.closed.delete(id);
  }
}
```

:::

## Đi qua code

- **`update` trả về `undefined`** khi luồng đã đóng. Người gọi buộc phải xử lý trường hợp đó, TypeScript nhắc giúp.
- **`prefix > 0`**: trùng bằng 0 thì coi là tin khác. Thà không nhận nhầm còn hơn biến câu trả lời này thành câu trả lời kia.
- **`streamId` trong tin thật** nếu có thì thắng ngay. Bạn làm chủ server thì hãy gửi kèm nó, và bỏ được cả phần đoán.
- **`now` truyền từ ngoài vào**, nên test chuyện hết hạn không cần chờ.

**Khác bản gốc:** chỉ có chữ, không có nội dung giàu định dạng; không có phương án lấy nháp mới nhất; không phân biệt người gửi trong nhóm.

## Edge case và cạm bẫy

- **Hai câu trả lời mở đầu giống nhau.** "Dạ, em xin trả lời…" khiến mọi nháp trùng vài chục ký tự. Vì lấy bản trùng **dài nhất** nên vẫn đúng khi nháp đã viết được một đoạn.
- **Tin thật tới trước mẩu nháp cuối.** Sổ "đã đóng" lo cả trường hợp này, không riêng nút Dừng.
- **Tải lại trang giữa chừng.** Nháp nằm trong bộ nhớ nên mất. Tin thật sẽ tới như tin bình thường.
- **Trình đọc màn hình.** `aria-live` trên bong bóng đang viết sẽ đọc lại cả đoạn sau mỗi mẩu. Nên đặt `aria-busy="true"` lúc đang viết, hoặc chỉ đọc khi xong.

## Dùng trong dự án

Bất cứ chỗ nào có bản tạm rồi có bản thật: câu trả lời AI, bình luận vừa gửi, file đang tải lên, nước đi trong ván 1v1 chờ server xác nhận. Công thức chung có ba dòng:

1. Khoá vẽ sinh ở client, không bao giờ đổi.
2. Có cách ghép bản thật với bản tạm, tốt nhất là một id client gửi lên và server trả lại.
3. Có sổ ghi những cái đã đóng, vì mạng không giữ đúng thứ tự.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgStreamDrafts.test.ts
import { describe, expect, it } from 'vitest';
import { StreamDrafts } from './tgStreamDrafts';

describe('stream drafts', () => {
  it('cập nhật nhiều lần vẫn một khoá, tin thật nhận lại đúng khoá đó', () => {
    const drafts = new StreamDrafts();
    const first = drafts.update('bot', 's1', 'Xin', 0);
    const second = drafts.update('bot', 's1', 'Xin chào bạn', 100);
    expect(second?.key).toBe(first?.key);
    expect(drafts.adopt({ id: 9, chatId: 'bot', text: 'Xin chào bạn!' }, 200)?.key).toBe(first?.key);
    expect(drafts.list('bot', 200)).toEqual([]);
  });

  it('hai luồng cùng lúc: chọn luồng có đoạn đầu trùng dài nhất', () => {
    const drafts = new StreamDrafts();
    drafts.update('bot', 'a', 'Cách nấu phở bò', 0);
    drafts.update('bot', 'b', 'Cách nấu bún', 50);
    expect(drafts.adopt({ id: 1, chatId: 'bot', text: 'Cách nấu phở bò Hà Nội' }, 60)?.streamId).toBe('a');
  });

  it('tin không liên quan thì không nhận', () => {
    const drafts = new StreamDrafts();
    drafts.update('bot', 'a', 'Cách nấu phở', 0);
    expect(drafts.adopt({ id: 1, chatId: 'bot', text: 'Ảnh của bạn đây' }, 10)).toBeUndefined();
    expect(drafts.adopt({ id: 2, chatId: 'khác', text: 'Cách nấu phở' }, 10)).toBeUndefined();
  });

  it('dừng rồi thì cập nhật tới muộn không làm sống lại', () => {
    const drafts = new StreamDrafts();
    drafts.update('bot', 'a', 'Một hai', 0);
    drafts.stop('a', 10);
    expect(drafts.update('bot', 'a', 'Một hai ba', 20)).toBeUndefined();
    expect(drafts.list('bot', 20)).toEqual([]);
  });

  it('bot chết giữa chừng: nháp tự hết hạn', () => {
    const drafts = new StreamDrafts(1000);
    drafts.update('bot', 'a', 'Đang nghĩ', 0);
    expect(drafts.list('bot', 999).length).toBe(1);
    expect(drafts.list('bot', 1000).length).toBe(0);
  });
});
```

:::

## So với thư viện và chuẩn web

- **Vercel AI SDK** quản lý danh sách tin với id do client hoặc server sinh, và giữ id đó từ lúc viết tới lúc xong, nên không cần đoán. Nó hoạt động được vì cả hai đầu cùng dùng một giao thức.
- **`useOptimistic` của React** lo phần "hiện bản tạm trong lúc chờ", còn ghép bản tạm với bản thật thì bạn vẫn phải chọn khoá cho đúng.
- **View Transitions** làm mượt được cú đổi DOM, nhưng nó che hậu quả. Giữ khoá thì không có gì để che.

## Nguồn

Đọc từ [Telegram Web K](https://github.com/morethanwords/tweb/tree/1ae8c3d000), bản mã nguồn tháng 12/2026, giấy phép GPL-3.0. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#37 Bong bóng AI trở thành tin thật** (bài này)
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
