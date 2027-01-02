---
title: 'Học từ Telegram #57: Làm tròn phần trăm bình chọn cho công bằng'
description: 'Ba lựa chọn hoà nhau thì là 33, 33, 33 hay 34, 33, 33? TDLib chọn công bằng hơn là cộng đủ 100, và chọn có phương pháp. So ba cách làm tròn cạnh nhau.'
date: '2027-01-01T09:04'
series: telegram
seriesOrder: 57
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-poll-percent.png
tags: ['telegram', 'algorithms', 'numbers', 'ui', 'polls']
---

Ba người, ba món, mỗi món một phiếu. Làm tròn từng số được 33%, 33%, 33%: tổng 99. Có người thấy thiếu 1% nên dùng thuật toán "phần dư lớn nhất" cho đủ 100, và ra 34%, 33%, 33%. Đủ 100 thật, nhưng món phở vừa thắng mà chẳng ai bầu thêm cho nó.

Sáu món hoà nhau còn tệ hơn: làm tròn từng số ra 17% sáu lần, tổng **102%**. Cuộc bình chọn nào trên Telegram cũng chạy qua một hàm viết riêng để tránh cả hai cảnh đó.

> [!TIP]
> **Tóm tắt**
> - Ưu tiên của Telegram: **bằng phiếu thì bằng phần trăm**, tổng **không quá** 100. Tổng đúng 100 thì tốt, không được cũng thôi.
> - Làm tròn xuống tất cả, rồi chia phần còn thiếu cho những lựa chọn gần số nguyên kế tiếp nhất.
> - Các lựa chọn bằng phiếu là **một nhóm**: cùng được cộng, hoặc cùng không.
> - Phần lẻ dưới một nửa thì không bao giờ được làm tròn lên.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-poll-percent" title="Demo tg-poll-percent" loading="lazy" style="height: 560px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-poll-percent" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgPollPercent.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgPollPercent.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Chọn từng ví dụ và nhìn dòng cuối mỗi cột. "Sáu món hoà nhau" làm cột đầu lố 100. "Ba món hoà nhau" làm cột giữa thiên vị. Bấm **Ngẫu nhiên** nhiều lần: cột cuối không bao giờ đỏ, nhưng đôi khi tổng chỉ 98 hay 99. Đó là lựa chọn, không phải lỗi.

## Telegram làm thế nào?

[get_vote_percentage](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/PollManager.cpp#L636-L650) bắt đầu bằng một comment nói rõ mục tiêu: lựa chọn bằng phiếu có phần trăm bằng nhau, và tổng không quá 100%.

```cpp
result[i] = static_cast<int32>(multiplied_voter_count / total_voter_count);
gap[i] = static_cast<int32>(static_cast<int64>(result[i] + 1) * total_voter_count - multiplied_voter_count);
```

Mọi thứ là số nguyên. `gap` cho biết còn thiếu bao nhiêu thì lên được số phần trăm kế tiếp, tính theo đơn vị 1/tổng để khỏi chia.

Sau đó [gom lựa chọn cùng số phiếu thành nhóm](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/PollManager.cpp#L652-L679) và loại hai loại nhóm: cộng lên là làm tròn sai chiều, và đúng một nửa nhưng đã từ 50% trở lên. Điều kiện sau giữ cho 50,5% và 49,5% thành 50% và 50%, thay vì 51% và 50%.

Cuối cùng [phát phần còn lại](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/PollManager.cpp#L692-L708) cho các nhóm, gần nhất trước:

```cpp
// dynamic programming or brute force can give perfect result, but for now we use simple greedy approach
```

Comment thẳng thắn: cách tham lam này không phải lúc nào cũng tốt nhất. Nhóm gần nhất có 3 lựa chọn mà chỉ còn 2 phần trăm để phát thì bỏ qua cả nhóm, và có thể có tổ hợp khác vừa hơn. Với số phần trăm trong bình chọn thì không ai thấy.

Có một chi tiết chỉ người từng bị mới viết: `options[voter_counts[i] + 1]`. Cộng 1 vì bảng băm của TDLib dùng khoá 0 để đánh dấu ô trống, mà "0 phiếu" là khoá hợp lệ.

## Cơ chế bên dưới: không thể có cả ba

Ta muốn ba điều: mỗi số đúng là số làm tròn của nó, bằng phiếu thì bằng phần trăm, và tổng đúng 100. Ba món hoà nhau cho thấy **không thể có cả ba**. Mỗi cách làm bỏ một điều:

| Cách | Làm tròn đúng | Hoà thì bằng | Tổng |
| --- | --- | --- | --- |
| Làm tròn từng số | có | có | 99, 101, 102… |
| Phần dư lớn nhất | gần đúng | **không** | đúng 100 |
| Telegram | gần đúng | có | tối đa 100 |

Chọn bỏ điều nào là chuyện của sản phẩm. Trong bình chọn, người ta nhìn xem **ai thắng**, nên bằng nhau phải trông bằng nhau. Trong biểu đồ tròn hay hoá đơn chia tiền, tổng mới là điều bất khả xâm phạm.

Đây là bài toán chia ghế quốc hội: chia số ghế nguyên theo tỉ lệ phiếu. Cách "phần dư lớn nhất" mang tên Hamilton, từ thế kỷ 18.

## Viết lại

```ts title=src/lib/tgPollPercent.ts
/**
 * Làm tròn phần trăm bình chọn: bằng phiếu thì bằng phần trăm, và tổng không bao giờ quá 100.
 * Theo cách PollManager::get_vote_percentage của TDLib. Viết lại từ đầu.
 */
export function pollPercents(votes: readonly number[]) {
  const total = votes.reduce((sum, count) => sum + count, 0);
  if (!total) return votes.map(() => 0);

  const percents = votes.map((count) => Math.floor((count * 100) / total));
  let left = 100 - percents.reduce((sum, percent) => sum + percent, 0);

  // các lựa chọn bằng phiếu đi thành một nhóm: cùng được cộng, hoặc cùng không
  const groups = new Map<number, number[]>();
  votes.forEach((count, i) => groups.set(count, [...(groups.get(count) ?? []), i]));

  const candidates = [...groups]
    .map(([count, members]) => {
      const floor = percents[members[0]];
      // còn thiếu bao nhiêu (tính theo phần của `total`) thì lên được số nguyên kế tiếp
      return { members, floor, gap: (floor + 1) * total - count * 100 };
    })
    .filter(({ gap, floor }) => {
      if (gap * 2 > total) return false; // phần lẻ dưới một nửa: cộng lên là làm tròn sai chiều
      return !(gap * 2 === total && floor >= 50); // đúng một nửa thì làm tròn về phía 50%
    })
    .sort((a, b) => a.gap - b.gap || b.members.length - a.members.length || a.members[0] - b.members[0]);

  for (const { members } of candidates) {
    if (members.length > left) continue; // không đủ cho cả nhóm thì bỏ qua, không chia cho một nửa nhóm
    for (const i of members) percents[i]++;
    left -= members.length;
  }
  return percents;
}
```

::: spoiler Xem toàn bộ src/lib/tgPollPercent.ts

```ts title=src/lib/tgPollPercent.ts
/**
 * Làm tròn phần trăm bình chọn: bằng phiếu thì bằng phần trăm, và tổng không bao giờ quá 100.
 * Theo cách PollManager::get_vote_percentage của TDLib. Viết lại từ đầu.
 */
export function pollPercents(votes: readonly number[]) {
  const total = votes.reduce((sum, count) => sum + count, 0);
  if (!total) return votes.map(() => 0);

  const percents = votes.map((count) => Math.floor((count * 100) / total));
  let left = 100 - percents.reduce((sum, percent) => sum + percent, 0);

  // các lựa chọn bằng phiếu đi thành một nhóm: cùng được cộng, hoặc cùng không
  const groups = new Map<number, number[]>();
  votes.forEach((count, i) => groups.set(count, [...(groups.get(count) ?? []), i]));

  const candidates = [...groups]
    .map(([count, members]) => {
      const floor = percents[members[0]];
      // còn thiếu bao nhiêu (tính theo phần của `total`) thì lên được số nguyên kế tiếp
      return { members, floor, gap: (floor + 1) * total - count * 100 };
    })
    .filter(({ gap, floor }) => {
      if (gap * 2 > total) return false; // phần lẻ dưới một nửa: cộng lên là làm tròn sai chiều
      return !(gap * 2 === total && floor >= 50); // đúng một nửa thì làm tròn về phía 50%
    })
    .sort((a, b) => a.gap - b.gap || b.members.length - a.members.length || a.members[0] - b.members[0]);

  for (const { members } of candidates) {
    if (members.length > left) continue; // không đủ cho cả nhóm thì bỏ qua, không chia cho một nửa nhóm
    for (const i of members) percents[i]++;
    left -= members.length;
  }
  return percents;
}

/** Làm tròn từng số một: dễ viết, tổng có thể là 99 hoặc 102. */
export const naivePercents = (votes: readonly number[]) => {
  const total = votes.reduce((sum, count) => sum + count, 0);
  return votes.map((count) => (total ? Math.round((count * 100) / total) : 0));
};

/** Phần dư lớn nhất: tổng luôn đúng 100, nhưng hai lựa chọn bằng phiếu có thể khác phần trăm. */
export function largestRemainder(votes: readonly number[]) {
  const total = votes.reduce((sum, count) => sum + count, 0);
  if (!total) return votes.map(() => 0);
  const percents = votes.map((count) => Math.floor((count * 100) / total));
  const order = votes.map((count, i) => ({ i, rest: (count * 100) % total })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  const left = 100 - percents.reduce((sum, percent) => sum + percent, 0);
  for (const { i } of order.slice(0, left)) percents[i]++;
  return percents;
}
```

:::

## Đi qua code

- **Chỉ có số nguyên.** `1/3 * 100` rồi so `>= 0.5` bằng số thực là tự tìm rắc rối ở đúng những ca hoà.
- **`gap * 2 > total`** thay cho `gap > total / 2`, để khỏi phải nghĩ về tổng lẻ.
- **`continue` chứ không `break`** khi nhóm quá đông: nhóm sau ít người hơn có thể vẫn vừa.
- **Thứ tự sắp có đủ ba khoá**, nên kết quả không phụ thuộc thứ tự duyệt của Map.

**Khác bản gốc:** bỏ trường hợp một người chọn được nhiều đáp án. Lúc đó tổng vốn không phải 100, và TDLib [chỉ làm tròn bình thường](https://github.com/tdlib/td/blob/61f2c63ee8/td/telegram/PollManager.cpp#L627-L634).

## Edge case và cạm bẫy

- **Một phiếu trong nghìn phiếu** ra 0%. Đừng để thanh biểu đồ biến mất: vẽ tối thiểu vài pixel, và hiện số phiếu bên cạnh.
- **99,6% làm tròn thành 100%** trong khi còn phiếu cho bên kia. Cách của Telegram vẫn có thể ra 100 và 0. Nếu điều đó gây hiểu lầm thì chặn ở 99.
- **Độ rộng thanh nên dùng tỉ lệ thật**, không dùng số đã làm tròn.
- **Số phiếu nhảy theo thời gian thực** thì phần trăm của lựa chọn không được bầu cũng đổi. Cho số chạy từ từ, như [bài 63](/blogs/telegram-animated-text).

## Dùng trong dự án

Bảng kết quả ván chơi, khảo sát, thanh "đã dùng bao nhiêu". Trước khi chép hàm nào, trả lời hai câu: hoà nhau mà lệch 1% có ai phàn nàn không, và tổng 99% có ai phàn nàn không. Thường chỉ một trong hai câu là "có".

## Kiểm thử

Vét cạn mọi bộ 4 lựa chọn từ 0 tới 11 phiếu, hơn hai vạn bộ, và kiểm ba tính chất thay vì kiểm từng đáp án.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgPollPercent.test.ts
import { describe, expect, it } from 'vitest';
import { largestRemainder, naivePercents, pollPercents } from './tgPollPercent';

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);

describe('poll percents', () => {
  it('ba lựa chọn bằng phiếu thì bằng phần trăm', () => {
    expect(pollPercents([1, 1, 1])).toEqual([33, 33, 33]);
    expect(largestRemainder([1, 1, 1])).toEqual([34, 33, 33]);
  });

  it('làm tròn từng số có thể ra 102', () => {
    expect(sum(naivePercents([1, 1, 1, 1, 1, 1]))).toBe(102);
    expect(pollPercents([1, 1, 1, 1, 1, 1])).toEqual([16, 16, 16, 16, 16, 16]);
  });

  it('với mọi bộ phiếu nhỏ: tổng không quá 100, bằng phiếu thì bằng phần trăm, nhiều phiếu hơn không bị ít phần trăm hơn', () => {
    for (let a = 0; a < 12; a++)
      for (let b = 0; b < 12; b++)
        for (let c = 0; c < 12; c++)
          for (let d = 0; d < 12; d++) {
            const votes = [a, b, c, d];
            const percents = pollPercents(votes);
            expect(sum(percents) <= 100).toBe(true);
            for (let i = 0; i < 4; i++)
              for (let j = 0; j < 4; j++) {
                if (votes[i] === votes[j]) expect(percents[i]).toBe(percents[j]);
                if (votes[i] > votes[j]) expect(percents[i] >= percents[j]).toBe(true);
              }
          }
  });
});
```

:::

## So với thư viện và chuẩn web

- **`Intl.NumberFormat`** với `style: 'percent'` làm tròn **từng số**, không biết gì về tổng. Thêm `maximumFractionDigits: 1` thì sai số nhỏ đi nhưng không mất.
- **`largest-remainder-round`** và `percent-round` trên npm đều ưu tiên tổng 100.
- **Dàn đều pixel** cho các cột cũng là bài này: chia 1000px cho 7 cột thì dư 6px phải cho ai.

## Nguồn

Đọc từ [TDLib](https://github.com/tdlib/td/tree/61f2c63ee8) (giấy phép Boost 1.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- **#57 Làm tròn phần trăm bình chọn cho công bằng** (bài này)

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
