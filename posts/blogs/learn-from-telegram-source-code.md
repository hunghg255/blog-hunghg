---
title: 'Học từ mã nguồn Telegram: bên trong Telegram Web A'
description: 'Mở đầu series đi sâu vào Telegram Web A: React tự viết (teact), MTProto chạy trong Web Worker, một global state duy nhất, service worker, và cách đọc 784 file.'
date: '2026-10-27T15:00'
series: telegram
seriesOrder: 0
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-series.png
tags: ['telegram', 'architecture', 'react', 'web-worker', 'source-code']
---

Trong series [Học từ mã nguồn các web lớn](/series/web), Telegram xuất hiện ở gần chục bài: cuộn xa vẫn nhanh, gọi Web Worker như hàm async, kéo vuốt chung chuột và cảm ứng, tin nhắn thoại… Lần nào đọc lại code cũng thấy thêm thứ mới. Đợt quét gần nhất, mở từng file trong `src/util`, `src/hooks`, `src/lib`, `src/components` và `src/modules`, tìm ra thêm khoảng 60 kỹ thuật đáng học. Nhiều quá để nhét vào một series chung, nên Telegram có series riêng, giống [series Facebook](/series/facebook).

Bài mở đầu này vẽ bức tranh tổng thể: Telegram Web A được ghép từ những mảnh nào, dữ liệu chạy qua đâu, và đọc repo theo thứ tự nào cho đỡ lạc.

> [!TIP]
> **Tóm tắt**
> - Telegram Web A là client web **mã nguồn mở** của Telegram ([Ajaxy/telegram-tt](https://github.com/Ajaxy/telegram-tt), giấy phép GPL-3.0). Bản trong repo [hunghg255/codebase](https://github.com/hunghg255/codebase) là code lấy từ trình duyệt (source map), còn mang tên cũ "Telegram WebZ".
> - Bốn mảnh chính: **teact** (React tự viết, khoảng 1.500 dòng), **teactn** (một global state duy nhất + reducer), **gramjs chạy trong Web Worker** (giao thức MTProto), và **service worker** (cache, push, phát media).
> - Hầu hết kỹ thuật hay nằm ở chỗ các mảnh này gặp nhau: cập nhật từ worker được gom theo nhịp animation, state được lưu lúc rảnh, UI vẽ trước khi server trả lời.
> - Series gồm 94 bài chia 15 phần: dữ liệu và đồng bộ, animation và giao diện, media/mobile/thông báo, soạn tin/media/chi tiết UI, lập lịch/worker/bộ nhớ, kỹ thuật mới của bản cuối 2026, giao thức và bảo mật, cấu trúc dữ liệu trong TDLib, đồ hoạ từ các app di động, ba phần về hiệu năng, và ba phần mới nhất về render, mạng và đồ hoạ. Mỗi bài có code viết lại và demo chạy trong bài.

## Telegram Web A là gì?

Telegram có hai client web chính thức: **Web K** và **Web A** (trước đây gọi là Web Z, nên `config.ts` trong bản dump vẫn ghi `APP_NAME = 'Telegram WebZ'`). Mã nguồn Web A nằm trong repo `Ajaxy/telegram-tt`. Điểm đáng chú ý nhất: nó trông như một app React nhưng không dùng React thật.

Vì Web A là mã nguồn mở (GPL-3.0), bạn có thể đọc trực tiếp trên GitHub. Series này vẫn làm như với các site khác: đọc bản production trong repo `codebase` để thấy đúng thứ đang chạy, rồi **viết lại từ đầu** bằng React + TypeScript để giải thích ý tưởng. Code trong bài không phải code của Telegram; nếu muốn dùng code gốc của họ thì phải tuân theo GPL.

Bản dump có 784 file trong `src`: 288 file `.tsx`, 144 file `.scss`, phần còn lại là TypeScript và vài thư viện vendored.

## Bốn mảnh ghép

```mermaid
flowchart LR
  subgraph Main["Luồng chính"]
    UI["Component teact"] -- "withGlobal: đọc state" --> G["Global state teactn"]
    UI -- "dispatch action" --> R["Reducer trong src/modules"]
    R -- "setGlobal" --> G
    R -- "callApi" --> P["api/gramjs/worker/provider.ts"]
  end
  subgraph Worker["Web Worker"]
    P -- "postMessage" --> W["api/gramjs/provider.ts + gramjs"]
    W -- "WebSocket MTProto" --> S[("Server Telegram")]
    W -- "update đã gom" --> P
  end
  SW["Service worker: cache, push, phát media"] -. "postMessage" .- UI
```

### 1. teact: React tự viết

`src/lib/teact` chỉ có 4 file, khoảng 1.500 dòng: `teact.ts` (component, hook), `teact-dom.ts` (render ra DOM thật, diff danh sách có key), `dom-events.ts` (event delegation, giống React), `teactn.tsx` (global state). API gần như React (`useState`, `useEffect`, `useCallback`, `memo`), nên đọc component không thấy lạ. Tự viết thì kiểm soát được từng chi tiết: ví dụ `teact-dom.ts` có một nhánh riêng cho danh sách rất dài (`teactFastList`) dùng một `DocumentFragment` và khoá thứ tự (`teactOrderKey`) để tránh di chuyển DOM thừa. [Bài #5](/blogs/telegram-teactn-store-fast-list) đi sâu vào phần này.

### 2. teactn: một global state, cập nhật theo frame

Toàn bộ dữ liệu (chat, tin nhắn, người dùng, cài đặt) nằm trong **một object** `GlobalState`. Reducer được đăng ký bằng `addReducer('tên', fn)` trong `src/modules/actions` (bản dump có 241 lần gọi `addReducer`). Component đọc state qua `withGlobal(mapStateToProps)`, giống `connect` của Redux.

Điểm khác Redux: `setGlobal` **không** báo cho component ngay mà gom lại và chạy một lần mỗi frame. Mười action trong cùng một frame chỉ gây một lượt render. Lúc khởi động, `global/index.ts` đọc state đã lưu từ lần trước (`loadCache`) để vẽ danh sách chat ngay trước khi kết nối xong; [bài #3](/blogs/telegram-persist-global-state) nói về cách lưu.

### 3. gramjs trong Web Worker

Telegram không dùng REST mà dùng giao thức MTProto qua WebSocket, có mã hoá và tuần tự hoá nhị phân riêng. Toàn bộ phần này (thư viện gramjs, `src/lib/gramjs`) chạy trong một **Web Worker**:

- Luồng chính gọi `callApi('sendMessage', …)` trong `api/gramjs/worker/provider.ts`. Hàm này gửi `postMessage` sang worker và trả về một Promise (cách làm giống [bài Worker RPC](/blogs/web-worker-promise-rpc) trong series web).
- Worker (`api/gramjs/provider.ts` và `api/gramjs/methods/*`) gọi server, chuyển kiểu dữ liệu MTProto thành kiểu gọn hơn (`api/gramjs/apiBuilders`), rồi trả về.
- Server đẩy update liên tục (tin mới, đang gõ, đã đọc…). Worker gom chúng lại rồi gửi về luồng chính theo lô, nhịp được chọn khớp với animation gửi tin ([bài #4](/blogs/telegram-realtime-update-batching)).

Nhờ vậy, mã hoá, giải mã và parse nhị phân không bao giờ chạy trên luồng vẽ UI.

### 4. Service worker

`src/serviceWorker` có ba việc: cache tài nguyên tĩnh (`assetCache.ts`), phát video/audio từng phần qua Range request (`progressive.ts`, xem [bài phát video qua service worker](/blogs/web-service-worker-range-streaming)), và Web Push (`pushNotification.ts`, [bài #14](/blogs/telegram-push-dedupe-read-receipts)).

## Đọc repo theo thứ tự nào?

1. **`src/index.tsx`** (40 dòng): thứ tự khởi động. Import `handleError`, `setupServiceWorker`, global state, rồi `dispatch.init()` và `TeactDOM.render(<App />)`. Có một chi tiết vui: double-click ở bất kỳ đâu sẽ in toàn bộ global state ra console.
2. **`src/global`**: `initial.ts` (hình dạng state ban đầu) và `cache.ts` (lưu/đọc state).
3. **`src/modules`**: `actions/api/*` (reducer gọi API), `actions/apiUpdaters/*` (reducer nhận update từ server), `reducers/*` (hàm thuần sửa state), `selectors/*` (đọc state).
4. **`src/api/gramjs`**: ranh giới với worker. `methods/messages.ts` là nơi đáng đọc nhất (gửi tin, upload, gửi lạc quan).
5. **`src/util`** và **`src/hooks`**: kho kỹ thuật nhỏ, mỗi file một việc. Đây là nơi phần lớn bài trong series bắt đầu.
6. **`src/components`**: chia theo vùng màn hình (`left` danh sách chat, `middle` cuộc trò chuyện, `right` thông tin, `mediaViewer`, `common`, `ui`). Đọc khi đã biết state và API chạy thế nào.

Mẹo khi đọc: grep tên action (ví dụ `'markMessageListRead'`) sẽ ra cả nơi `addReducer` lẫn nơi `dispatch`, nên lần theo một luồng từ click tới API rất nhanh. Bản dump là source map nên tên biến, comment và kiểu TypeScript còn nguyên.

## Series này có gì?

Danh sách đầy đủ ở cuối bài và ở [trang series](/series/telegram). Tóm tắt:

- **Phần 1, dữ liệu và đồng bộ**: gửi tin lạc quan khớp tin thật bằng `randomId`; lịch sử tin nhắn chia "hai đảo"; lưu global state lúc rảnh; gom update realtime; store tự viết và diff danh sách.
- **Phần 2, animation và giao diện**: sắp xếp danh sách chat bằng FLIP mà không đo DOM; ảnh bay giữa hai cây DOM trong media viewer; bố cục album theo hàm chi phí; giờ gửi nằm gọn trong bong bóng chat; composer biến hình và component `Transition`.
- **Phần 3, media, mobile, thông báo**: thumbnail 100 byte; player sticker; `--vh`, bàn phím ảo, nhấn giữ và số điện thoại; đánh dấu đã đọc và thông báo không trùng.
- **Phần 4, soạn tin, media, chi tiết UI**: rich text ⇄ entities, thanh định dạng nổi và nháp theo chat; ô nhập tự giãn, tin chỉ có emoji và gom tin theo ngày/người/album; bảng emoji/sticker chỉ render nhóm đang xem; `mediaLoader` gộp request, ảnh mờ sang nét; trình phát audio toàn cục; màn tải đua 700ms và ba mức animation; PanZoom bằng `matrix()`; ngày dính khi cuộn và khoá cuộn khi đổi tab; vùng thả file, nén ảnh, copy ảnh; tiêu đề nhấp nháy và favicon đếm tin mới.
- **Phần 5, lập lịch, worker, bộ nhớ, khởi động**: hoãn việc khi có animation nặng; vá getter để bắt layout thrashing; hai worker nói thẳng với nhau; đồng hồ chung thay cho tin nhắn từng khung; thay instance WASM để trả bộ nhớ; bản chụp giao diện hiện trước JavaScript; làm nóng lúc rảnh; cập nhật thư mục bằng so tham chiếu; tự dò số phần tải song song; Web Locks báo tab kia đã chết.
- **Phần 6, kỹ thuật mới trong bản cuối 2026**: tô sáng chữ bằng CSS Custom Highlight; hạn mức CPU cho widget; bong bóng AI trở thành tin thật; đoán thấp để render đúng một màn hình; nền loang màu 50×50; chữ hiện từng từ trên ô soạn; bàn giao khoá giải mã qua lần tải lại; một canvas ba màn hình cho danh sách dài.
- **Phần 7, giao thức, bảo mật, đồng bộ**: giờ server suy từ mọi gói tin; gửi cả chuỗi mà server vẫn chạy đúng thứ tự; mật khẩu không rời máy (SRP); bốn emoji chống nghe lén; để file ở CDN mà không tin CDN; cây Merkle cắt tỉa; băm cả danh sách thành một số; link file hết hạn; huỷ việc chung khi người cuối cùng rút lui.
- **Phần 8, cấu trúc dữ liệu và lưu trữ**: id chừa chỗ cho tin đang gửi; danh sách phân trang chỉ hiện tới chỗ chắc chắn; binlog chịu được mất điện; Map lớn không khựng khi nới; điểm hay dùng tự phai; làm tròn phần trăm bình chọn.
- **Phần 9, đồ hoạ và chuyển động**: hạt che spoiler chạy trên GPU; tin nhắn tan thành bụi; đốm sáng giọng nói; nền chữ bo góc lõm; đổi đích giữa chừng mà không khựng; chữ chỉ động phần khác nhau.
- **Phần 10, hiệu năng khi vẽ và bố cục**: gộp lớp hoà trộn lúc đứng yên; chỉ đo vị trí khi có gì đổi; `contain` giúp chỗ nào và hại chỗ nào; tính bố cục chữ ở luồng khác; bóng đổ chín mảnh; làm mờ không phụ thuộc bán kính; cache khung hình bằng phần chênh lệch.
- **Phần 11, hiệu năng CPU và cấu trúc dữ liệu**: bảng băm phẳng; nghìn hẹn giờ với một `setTimeout`; min max của khoảng bất kỳ; tách số 62 bit lúc đăng nhập; `Intl.DateTimeFormat` đắt thế nào; bản ghi chỉ đọc trường cần.
- **Phần 12, hiệu năng mạng, lưu trữ và bộ nhớ**: ráp gói không chép lại; gom lần ghi vào một giao dịch; chỉ mục một phần; cuộn thẳng tới chín năm trước; thả phần nặng của dòng ở xa.
- **Phần 13, render và tính toán**: signal cho thứ đổi 60 lần một giây; đóng băng props của hộp thoại đang đóng; đo trước rồi ghi vào đúng một vùng nhớ; tìm link bắt đầu từ dấu chấm; danh sách tự cập nhật mà không truy vấn lại.
- **Phần 14, mạng**: đua nhiều đường kết nối nhưng biết chờ; nhịp tim co giãn theo độ trễ; mốc chỉ tiến khi phía trước đã xong; nhớ những mẩu đã mở được file.
- **Phần 15, đồ hoạ và tương tác**: kính lỏng trong một shader; nhận ra hình vẽ tay; làm rõ ảnh tối theo vùng; trích dẫn bám chỗ cũ khi tin bị sửa.

Phần 5 và 6 đọc thẳng từ repo công khai tại các commit tháng 12/2026, và mở rộng ra ngoài Web A: thêm Telegram Web K ([morethanwords/tweb](https://github.com/morethanwords/tweb)), cùng một bài từ Telegram Desktop. Link trong các bài này trỏ tới đúng commit và đúng dòng. Bản mới khác bản dump ở Phần 1 tới 4 khá nhiều, nên tên file có thể không trùng.

Phần 7 tới 9 rời khỏi trình duyệt: phần lớn đọc từ [TDLib](https://github.com/tdlib/td) (C++, lõi dùng chung của nhiều app Telegram), [Telegram cho Android](https://github.com/DrKLO/Telegram) và [cho iOS](https://github.com/TelegramMessenger/Telegram-iOS). Ý tưởng lấy từ đó, còn code viết lại và demo vẫn là TypeScript chạy trong trình duyệt.

Mỗi bài theo một khuôn: vấn đề, Telegram làm thế nào (kèm đường dẫn file), cơ chế bên dưới, code viết lại, edge case, test mẫu. Với mỗi bài, mình cố tìm cả **lỗi** trong code gốc: một codebase tốt vẫn có lỗi, và hiểu vì sao nó sai giúp hiểu kỹ thuật kỹ hơn.

### Telegram trong series web

Các bài này đã viết trước, nằm trong series chung vì so sánh nhiều site. Nên đọc kèm:

- [Cuộn xa vẫn nhanh với fastSmoothScroll](/blogs/web-telegram-fast-smooth-scroll)
- [Gọi Web Worker như một hàm async](/blogs/web-worker-promise-rpc)
- [Bầu một tab chủ cho thông báo](/blogs/web-leader-tab-notifications) (HubSpot và Telegram)
- [Autocomplete ngay tại con trỏ](/blogs/web-caret-autocomplete-contenteditable) (Ello và Telegram)
- [Kéo, vuốt chung cho chuột và cảm ứng](/blogs/web-unified-pointer-gestures)
- [Nội suy màu khi đổi theme, khi cuộn](/blogs/web-color-interpolation-theme-scroll) (Telegram và Anchor)
- [Phát video qua service worker](/blogs/web-service-worker-range-streaming) (Telegram và Outlook)
- [Lấy màu từ ảnh, chọn màu chữ](/blogs/web-colors-from-images)
- [Tin nhắn thoại, waveform và nén 5 bit](/blogs/web-voice-message-waveform)

## Chạy demo

Demo của series nằm chung app với series web: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns). Route của các bài Telegram có tiền tố `tg-`.

```bash
cd examples/web-patterns
npm ci
npm run dev   # mở http://localhost:5173/#/tg-mobile
```

Hoặc mở thẳng trên [StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns).

---

Bài này thuộc series **[Học từ mã nguồn Telegram](/series/telegram)** (95 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Mở đầu*

- **Mở đầu: bên trong Telegram Web A** (bài này)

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

*Phần 13: render và tính toán*

- [#82 Signal: đổi 60 lần một giây, không render lại](/blogs/telegram-signal)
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
