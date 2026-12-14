---
title: 'Học từ mã nguồn Facebook: cách đọc code minify (mở đầu series)'
description: 'Hệ module __d/require, gatekeeper, requireCond, JSResource của facebook.com và cách giải mã code minify từng bước. Mở đầu series 325 kỹ thuật frontend.'
date: '2026-10-27T11:10'
series: facebook
seriesOrder: 0
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-series.png
tags: ['facebook', 'react', 'javascript', 'frontend', 'series']
---

Facebook là một trong những ứng dụng web lớn nhất thế giới, chạy hàng triệu dòng JavaScript trên đủ loại thiết bị và mạng. Họ không open-source frontend của facebook.com, nhưng **bundle JavaScript gửi xuống trình duyệt thì ai cũng tải về đọc được**. Repo [facebook-codebase](https://github.com/hunghg255/facebook-codebase) chứa hơn 1.600 file như vậy, tải từ bản "Comet" (bản React hiện tại của facebook.com). Để tìm cho đủ, mình đã lập chỉ mục mọi lời gọi `__d(...)` trong repo: khoảng 25.000 khai báo module trong 1.451 file, tương ứng hơn 17.000 tên module khác nhau (một module thường có mặt ở nhiều bundle).

Series này đi qua những module mình thấy **hay nhất và dễ mang sang dự án khác nhất**. Mỗi bài có 4 phần:

1. Facebook giải quyết vấn đề gì và giải quyết thế nào, kèm phân tích code gốc.
2. Code viết lại bằng **React 19 + TypeScript**, gọn và có comment.
3. **Demo chạy ngay trong bài**: bấm, cuộn, hover thử luôn.
4. Bên trong trình duyệt, các bẫy, edge case và cách kiểm thử khi đưa vào production.

> [!TIP]
> **Tóm tắt**
> - Bundle JS của facebook.com đọc được, và chứa rất nhiều kỹ thuật frontend đáng học.
> - Đọc được nó chỉ cần nắm vài quy ước: `__d` (define), `b("X")` (require), 6 tham số factory, gatekeeper `gkx`, `cr:` và `JSResource`.
> - Series viết lại 325 kỹ thuật bằng React 19 + TypeScript, chia 52 phần, mỗi bài có demo chạy ngay trong trang. Các phần sau cùng đi vào kết nối realtime, bên trong Relay, trình phát video, Messenger và văn bản, canvas/bản đồ, các bug kinh điển, rồi chữ hai chiều, nén log, điều phối âm thanh, lịch chạy lúc rảnh, sticker, Hot Like, tự phát video, cuộn chuột, keyframes, và cuối cùng là mention, thời gian tương đối, cache, định dạng tin nhắn, khoá giữa các tab, màu da emoji, rồi chỉ báo đang nhập, hàng đợi lưu khi tab ẩn, số rút gọn, chặn bão log, sắp xếp tự nhiên và đoán markdown, rồi ảnh thu nhỏ video, phát hiện video kẹt, hàng đợi tải chung cho cả trang, đồng hồ đếm giờ xem dùng chung, chỉ mục tìm bạn bè và gộp lời gọi có thử lại, rồi phím tắt theo lớp, regex hashtag cho mọi hệ chữ, sự kiện giữa các tab, ghép danh sách và thời lượng, sao chép có đường lùi và bốn cái pool nhỏ, rồi phát hiện chế độ tương phản cao, theo dõi kích thước bằng iframe, textarea tự giãn, khung vùng chọn, thanh tiến trình giả và lệnh xoá chữ theo grapheme, rồi thứ tự Tab cho popover, Web Push, license DRM qua EME, dán HTML vào editor, một video nhiều chỗ và cache tải trước video, rồi IntersectionObserver dự phòng, đường dẫn hướng cho video 360, nhiều luồng trên một kết nối MQTT, đọc URL an toàn, xoá chữ quanh thực thể và localStorage cho chắc, rồi cache cho bảng cuộn dài, toán của carousel, menu nhảy tới vùng bằng Alt + /, áp lực ngược phía ghi, handle đăng ký trả ngay và bài đăng hiện ngay khi bấm Đăng, rồi âm báo một lần cho nhiều tab, sổ timer khi chuyển trang mềm, đo thao tác theo kịch bản, tự đo tỉ lệ mất log, tải bảng theo từng ô và hàng đợi tải ảnh, rồi một bộ lắng nghe cho cả trang, đo độ trễ sự kiện, dựng URL có kiểu, gắn token chống CSRF, ngữ cảnh log theo DOM và định dạng ngày theo khoảng, rồi sổ ghi thanh cố định khi cuộn, ghép Resource Timing với request, cài đặt hai bản có xác nhận, ngữ cảnh cho callback bất đồng bộ, cắt danh sách cho vừa thanh bên và số liệu phiên tìm kiếm, rồi đọc marker JPEG để đoán ảnh 360, store quay lui và phát lại, ghi chú đo lường có kiểu, trạng thái giao diện ghi vào URL, khoảng năm tháng ngày giữa hai ngày, chấm xanh online tự tắt, rồi chuỗi hoạt ảnh không trôi, đại số easing, đổi mặt cười thành emoji, thanh tua video, khoảng ngày có kỳ so sánh và chạy hàm khi đủ nhiều sự kiện, rồi đường dẫn nút theo dõi, máy trạng thái đo độ trễ realtime, vùng chọn ngược trong Draft.js, giải mã ảnh trong trình duyệt, hàng đợi nhấp nháy tiêu đề tab và cây lá của khối chữ, rồi gõ bằng bộ gõ trong Draft.js, vùng chọn thành hai con số, kho dữ liệu theo khoá với bộ tải gom, tín hiệu gửi bằng ảnh, giấu địa chỉ link trong thanh chat và bộ lọc URI đổi tên miền, rồi chia bề rộng dock chat, đổi khoá cả cây khối Draft.js, đếm tương tác với video, chẩn đoán kết nối MQTT, giữ chỗ đọc khi DOM đổi và khung xem ảnh chọn bản theo mật độ điểm ảnh, rồi túi gom đăng ký để huỷ một lần, câu tìm kiếm có cấu trúc, lịch chạy quảng cáo theo giờ, giờ trong ngày vòng qua nửa đêm, danh sách bạn xếp hạng sẵn và con trỏ lật ảnh trên cửa sổ album, rồi một request nhận nhiều phản hồi, giới hạn góc nhìn ảnh 360, ghi style qua `cssText`, cầu `postMessage` có bản giả chạy sớm, module tải lười giữ mức ưu tiên và cây đoạn thời gian dựng từ Resource Timing, rồi giờ địa phương rơi vào chỗ hở hay chỗ chồng của giờ mùa hè, xoá vùng chọn trong cây khối Draft.js, cửa sổ tua lại của video trực tiếp, kiểm tra phần tử hiện ra khi cuộn, chọn đường đi cho một lần dán và bộ đếm thời gian tự thân, rồi menu chọn thoát khỏi khung cuộn, đường đi điều hướng kèm điểm bấm, chia chiều rộng cột bảng theo flexGrow, popup tự đổi kích thước theo nội dung, dirty bit cho từng hàng danh sách và thử lại trang API bằng cách chia đôi limit, rồi đồng hồ "x phút trước" hẹn đúng lần đổi chữ, cổng quyết định có báo tin nhắn hay không, chuỗi nguồn dự phòng cho request Relay, chính sách thử lại của Graph API, trang bình luận có cờ ẩn hiện và id cuộc trò chuyện có kiểu, rồi số đỏ trên biểu tượng thông báo kèm lịch sử số đếm, so hai ảnh chụp danh sách bình luận, tìm trong cuộc trò chuyện với tin lính canh, cửa sổ cuộc gọi bắt tay bằng hai nonce, bộ chọn ngày điền dần và dàn phẳng interaction trace, rồi log luồng đăng bài có video, tóm tắt cuộc gọi qua lần tải lại, timeout theo tốc độ khi gửi từng phần, đọc URL theo bảng kiểu của route, cổng chuyển dần sang endpoint mới và tìm emoji theo từ đồng nghĩa, rồi tua lại trạng thái debug của video, lọc lỗi theo cửa sổ có trọng số, video dự phòng khi tab không hoạt động, chọn số vạch trục cho nhãn không trùng, LRU xoá theo thế hệ và cắt chữ nhiều nút bằng tìm nhị phân, rồi hồi sinh dấu đánh dấu trong payload server, chờ phần tử được gắn vào DOM, kiểm tra bất biến cây khối Draft.js, đếm khung rớt của animation, gộp sâu với chiến lược mảng và dispatcher đăng ký store tường minh, rồi pool canvas WebGL có giới hạn, theo dõi nơi còn gọi code cũ, lệnh DOM gửi kèm response, bảng route sắp theo độ cụ thể, thay token không lặp dấu câu, khoá cache từ props, hai hàm so sâu, debounce chạy đầu, JSON-RPC hai chiều với iframe, cắt chữ không cắt đôi range, ô nhập mốc thời gian, hook state lưu localStorage, trộn bình luận theo giây video, video tự lặp có giới hạn, cập nhật chờ thread về, câu trả lời mẫu có ô điền, đổi store thành Promise, ghép hàm so sánh, phân biệt kéo với bấm, định dạng thời lượng và mốc phụ đề, xoay ảnh 360 theo cuộn, di chuyển khối trong cây Draft.js, bộ phát sự kiện khi đang phát, nhãn giờ hẹn theo múi của tiệm, ô hạn dùng thẻ, đọc trường JSON theo đường dẫn, so vùng nhắm quảng cáo, tự đọc chuỗi ISO 8601, đóng băng sâu, toạ độ có hệ, placeholder vẫn hiện khi focus, chọn lại cùng tệp, chặn bôi đen theo vùng, khoá tỉ lệ với điểm ảnh thật, thả cả thư mục, cảnh báo Self-XSS trong console, chuỗi đã dịch giả làm chuỗi, che mờ trừ một phần tử, cấu hình tooltip từ data-*, lịch sử ngôn ngữ trong cookie, rồi callback đúng một lần cho request CORS, ghi nhận khi phần tử hiện trọn vẹn, menu mở khi rê chuột, đóng popover khi khung cuộn trôi đi, menu chọn một và chọn nhiều, giữ con trỏ khi đổi sang soạn thảo khối, rồi huỷ vùng trang theo cây, bật tắt behavior theo lớp, nghe nhiều store mà tính lại một lần, thông báo desktop thay nhau theo tag, nháp ô soạn bài giữ tệp đang tải và số bình luận đổi ngay mà chuỗi hiển thị không lệch, rồi ghép ô soạn thành chuỗi và range mention, bộ nhớ snapshot cho debugger, toàn màn hình cho trình phát video, giới hạn HD và ngưỡng MOS, kiểm link và email trong form bán hàng, và kiểu chữ tại con trỏ của Draft.js.
> - Nhiều bài chỉ ra lỗi thật trong code gốc (tên sự kiện gõ sai, regex lọt khoá, bộ rút hàng đợi bỏ đói trình duyệt), đã kiểm chứng bằng cách chạy lại.
> - Các đoạn "Kiểm thử" trong bài là **bản phác** để bạn tham khảo, không nằm trong repo ví dụ.

> [!WARNING]
> Mã nguồn của facebook.com thuộc bản quyền của Meta và không có license cho phép tái sử dụng. Đừng copy nguyên văn vào dự án. Toàn bộ code trong series này được **viết lại từ đầu** dựa trên ý tưởng đọc được. Những đoạn code gốc trích trong bài chỉ dài vài dòng để phân tích. Những phần Meta đã open-source (React, [StyleX](https://stylexjs.com), [Lexical](https://lexical.dev), [fbt](https://facebook.github.io/fbt/)) thì nên dùng bản chính thức.

Trước khi vào từng kỹ thuật, ta cần hiểu cách "đọc" đống code này. Phần dưới đây dài, nhưng đọc một lần thì cả 325 bài sau sẽ dễ đọc hơn nhiều.

## Hệ module của facebook.com

Facebook không dùng ES module (`import`/`export`) hay webpack runtime ở production. Họ có hệ module riêng, đi kèm một runtime nhỏ được nạp đầu tiên trong trang (trong repo là file `000/entry.js`). Mỗi file JS gửi xuống là một chuỗi lời gọi `__d(...)`:

```js
__d("useDelayedState", ["React", "clearTimeout", "emptyFunction", "setTimeout"], (function (a, b, c, d, e, f) {
  "use strict";
  e.exports = a;
  var g = b("React");
  function a(a) { /* ... */ }
}), null);
```

### `__d` chỉ đăng ký, chưa chạy

`__d(id, deps, factory, flags)` viết tắt của **define**. Đọc runtime trong `000/entry.js`, ta thấy nó chỉ lưu một bản ghi gồm `id`, danh sách dependency và hàm factory vào một map toàn cục. **Factory chưa chạy.** Factory chỉ chạy ở lần đầu tiên có ai đó `require(id)`. Kết quả được giữ lại trong `module.exports`, lần `require` sau trả về luôn.

Hệ quả thực tế: tải về 2MB JS không có nghĩa là phải **thực thi** 2MB JS lúc khởi động. Phần đắt nhất của JavaScript trên điện thoại yếu thường là parse và execute, không phải tải. Module nào chưa cần thì chỉ tốn chi phí parse cú pháp, chưa tốn chi phí chạy.

Vài chi tiết khác đọc được từ runtime:

- `require` của module chưa từng chạy sẽ tự bọc trong `ErrorGuard.applyWithGuard` (xem [bài #6](/blogs/facebook-error-guard)). Factory nào throw thì module bị đánh dấu `hasError`, các lần `require` sau ném lại lỗi `Requiring module "X" which threw an exception`. Lỗi không bị nuốt.
- Mỗi module có `refcount`. Khi mọi nơi cần nó đã `require` xong, bản ghi trong map bị xoá cho nhẹ bộ nhớ. Ai cần thì đã giữ `exports` rồi.
- Khi bật cờ `profile_require_factories`, runtime đo `factoryStart`/`factoryEnd` của từng module. Đây là cách họ biết module nào làm chậm lúc khởi động.
- Nếu `exports` là function chưa có `displayName`, runtime gắn thêm `"(tên hàm) [from ModuleName]"`. Nhờ vậy React DevTools vẫn hiện tên dễ đọc dù code đã minify.

### 6 tham số `(a, b, c, d, e, f)`

Factory luôn nhận 6 tham số chuẩn theo đúng thứ tự runtime truyền vào:

| Tham số | Là gì | Dùng thế nào |
| --- | --- | --- |
| `a` | `global` (window) | hiếm khi dùng, thường bị minifier **tái sử dụng làm biến khác** |
| `b` | `require` | `b("React")` |
| `c` | `requireDynamic` | gần như không dùng |
| `d` | `requireLazy` | `d(["X"], cb)`: chờ module X sẵn sàng rồi gọi cb |
| `e` | `module` | `e.exports = ...` |
| `f` | `exports` | `f.isOnline = ...` |

Nếu factory khai báo **nhiều hơn 6 tham số**, runtime truyền thêm `exports` của các dependency theo đúng thứ tự trong mảng `deps`. Ví dụ module `gkx` có deps `["invariant", "BanzaiLazyQueue", "emptyFunction"]` và factory `(a, b, c, d, e, f, g)`. Lúc đó `g` chính là `invariant`, nên trong code bạn sẽ thấy `c != null || g(0, 3444, a)`. Đó là `invariant(c != null, ...)` với **mã lỗi số** thay cho message, vì message bị bỏ khỏi bản production để giảm dung lượng.

> [!TIP]
> Minifier tái sử dụng tên tham số rất mạnh tay. `a` vừa là `global`, vừa là tên hàm được export (`e.exports = a; function a() {}` nhờ hoisting), vừa là tham số đầu tiên của hàm đó. Khi đọc, đừng tin tên biến. Hãy xem **nó được gán ở dòng nào gần nhất**.

### Bảng tra nhanh khi đọc

| Thấy gì | Nghĩa là |
| --- | --- |
| `!0` / `!1` / `void 0` | `true` / `false` / `undefined` |
| `a === void 0 && (a = 0)` | tham số mặc định `a = 0` |
| `x != null ? x : y` | `x ?? y` |
| `(h \|\| (h = b("X")))` | lazy require: chỉ require X ở lần dùng đầu tiên |
| `babelHelpers["extends"]({}, a, b)` | `{ ...a, ...b }` |
| `babelHelpers.objectWithoutPropertiesLoose(a, ["children"])` | `const { children, ...rest } = a` |
| `this.$1`, `this.$2`, `c.$6 = function` | private field / method của class, đã bị đổi tên theo số thứ tự |
| `g.jsx("div", {...})` | JSX đã biên dịch: `<div {...} />` |
| `g._("...")` | `fbt`: chuỗi đã dịch (i18n) |

### Gatekeeper: `gkx("1475760")`

Facebook bật/tắt tính năng theo người dùng bằng **gatekeeper** (GK). Đọc module `gkx`, ta thấy:

- Server nhúng sẵn kết quả của các GK mà trang cần vào HTML (file `gkxData` trong repo), dạng `{ "1475760": { result: false, hash: "AT7..." } }`. Client **không tự tính** điều kiện, chỉ đọc kết quả.
- Lần đầu một GK được đọc, `gkx` gửi một event `gk2_exposure` (qua `BanzaiLazyQueue`, xem [bài #7](/blogs/facebook-batch-logger)). Mỗi GK chỉ gửi một lần. Đây là **exposure logging** cho A/B test: chỉ người dùng thực sự **chạm tới** đoạn code có GK mới được tính vào thí nghiệm, nên kết quả thí nghiệm không bị loãng.

Bài học mang đi được: feature flag nên log exposure ở **thời điểm đọc flag**, không phải lúc tải trang.

### `requireCond` và `cr:1234`: chọn module lúc build

Bạn sẽ thấy những dependency kỳ lạ như `"cr:1142206"` và `b("cr:1142206")`. Đây là kết quả của `requireCond`: chọn module **ở bước build/serve**, tuỳ điều kiện (bản dev hay prod, đang trong thí nghiệm nào…). Module `requireCond` gốc trong runtime chỉ có một dòng `throw new Error("Cannot use raw untransformed requireCond.")`, nghĩa là mọi lời gọi đều phải được compiler biến đổi trước.

Ví dụ trong `CometInfiniteScrollSuspenseList`, `b("cr:1142206")` là một công cụ debug cho việc tải thêm ở cuối danh sách. Code luôn viết `b("cr:1142206") != null && b("cr:1142206").log(...)`, nghĩa là điều kiện có thể chọn `null` cho slot đó. Với người dùng thường, module debug có thể không hề có mặt trong bundle. Với nhân viên nội bộ, slot đó là module thật. Đây là phiên bản "build-time" của `if (process.env.NODE_ENV !== 'production')` mà ta quen dùng.

### `JSResource`: code splitting kiểu Facebook

`React.lazy(() => import("./X"))` là cách ta code-split. Ở Facebook là `JSResource("X")`:

- `JSResource("X")` trả về một **reference** (`JSResourceReference`), được cache theo tên module. Gọi bao nhiêu lần cũng ra cùng một object.
- `.preload()` báo `Bootloader` tải trước, chưa chạy. `.load()` trả về Promise của module.
- Có hai hàm lấy module **đồng bộ**, trả về `null` nếu chưa được:
  - `getModuleIfRequireable()`: code đã tải về (module đã được `__d`) thì `require` luôn và trả về, kể cả khi factory chưa từng chạy.
  - `getModuleIfRequired()`: chỉ trả về nếu module **đã được require** ở đâu đó rồi.

  Nhờ hai hàm này, component có thể render đồng bộ khi code đã có sẵn thay vì suspend. `BootloaderResource.read` dùng `getModuleIfRequireable`, và ta sẽ gặp lại đúng ý tưởng này trong [bài #3](/blogs/facebook-preload-on-hover).
- `Bootloader` biết mỗi module nằm trong file JS/CSS nào (qua "resource map" server gửi xuống), gom nhiều module vào ít request, tải CSS đi kèm và theo dõi lỗi tải.

```mermaid
flowchart LR
  A[HTML từ server] --> B[runtime entry.js]
  A --> C[gkxData + resource map]
  B --> D[__d đăng ký factory]
  D --> E{require lần đầu?}
  E -- có --> F[chạy factory, lưu exports]
  E -- không --> G[trả exports đã cache]
  H[JSResource.preload] --> I[Bootloader tải file JS]
  I --> D
```

## Giải mã một module từ đầu tới cuối

Lấy module nhỏ `useDelayedState` (thư mục `hooks/` của repo) làm ví dụ. Phần lõi trông như sau:

```js
a = g.useCallback(function (a, c, f) {
  c === void 0 && (c = 0), f === void 0 && (f = b("emptyFunction")),
  b("clearTimeout")(e.current), e.current = null,
  c === 0 ? (d(a), f(a)) : e.current = b("setTimeout")(function () {
    d(a), f(a), e.current = null
  }, c)
}, []);
return [c, a]
```

**Bước 1: tìm xem biến nào là gì.** Phía trên đoạn này có `a = g.useState(a); var c = a[0], d = a[1], e = g.useRef(null);`. Vậy `c` là state, `d` là `setState`, `e` là ref giữ timer. Trong `useCallback`, tham số `a, c, f` **che** các biến bên ngoài: `a` là giá trị mới, `c` là độ trễ, `f` là callback.

**Bước 2: tách các biểu thức nối bằng dấu phẩy** thành từng câu lệnh, và đổi `x === void 0 && (x = ...)` thành tham số mặc định.

**Bước 3: đổi `cond ? (A, B) : C` thành `if/else`.**

**Bước 4: đặt tên và thêm type:**

```ts
function useDelayedState<T>(initial: T) {
  const [state, setState] = useState(initial);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // unmount thì huỷ timer đang chờ
  useEffect(() => () => clearTimeout(timerRef.current ?? undefined), []);

  const setDelayedState = useCallback(
    (value: T, delay = 0, callback: (value: T) => void = () => {}) => {
      clearTimeout(timerRef.current ?? undefined); // lần set mới huỷ lần đang chờ
      timerRef.current = null;
      if (delay === 0) {
        setState(value);
        callback(value);
      } else {
        timerRef.current = setTimeout(() => {
          setState(value);
          callback(value);
          timerRef.current = null;
        }, delay);
      }
    },
    [],
  );

  return [state, setDelayedState] as const;
}
```

Đọc ra rồi thì thấy đây là một hook rất hữu ích: `setOpen(true, 300)` để tooltip chỉ hiện khi hover đủ lâu, `setOpen(false)` để tắt ngay và **huỷ luôn** lần hiện đang chờ. Đây chính là cơ chế chống "nháy" tooltip khi rê chuột qua nhanh.

Mẹo đọc nhanh cho mọi module:

- **Đọc danh sách dependency trước.** `["CometMouseActivity", "JSScheduler", "setTimeout"]` đã cho biết module này làm gì với chuột, có lập lịch, có hẹn giờ.
- **Tìm chuỗi.** Tên lỗi, tên event, tên log (`"Network switched to offline"`, `"COMPONENT_UNMOUNTED"`) là manh mối tốt nhất.
- **Đọc theo cụm.** Một tính năng thường gồm 5–15 module có tên giống nhau (`CometToaster*`, `Error*`). Đọc cả cụm dễ hiểu hơn đọc lẻ từng file.
- **Kiểm chứng bằng cách viết lại và chạy thử.** Đó là cách mình làm cho cả series này.

## 325 kỹ thuật trong series

Series chia làm năm mươi hai phần. **Phần 1** (#1–#8) tập trung vào hạ tầng chạy ngầm: observer, logging, lỗi, mạng, focus. **Phần 2** (#9–#20) đi sang những thứ người dùng nhìn thấy: mẹo CSS không cần JS, thanh cuộn, modal, popover, tab, khung chat, bố cục ảnh. Cuối phần 2 là các kỹ thuật giữ cho một SPA chạy lâu vẫn nhanh và ổn định. **Phần 3** (#21–#37) là đợt đọc lại toàn bộ bundle, từng thư mục và từng file: Smart Compose, MQTT ngay trong trình duyệt, đo thời gian dùng, engine animation, bootloader, xử lý ảnh trong worker, kéo-thả và các module hạ tầng nhỏ. Ba phần tiếp theo đi sâu thêm một lượt nữa: **Phần 4** (#38–#42) là Messenger và realtime (đồng bộ tin nhắn theo seqID, ID sinh ở client, đo thời gian gửi tin, bộ điều phối request); **Phần 5** (#43–#50) là các module sản phẩm như composer, thanh toán, quảng cáo, Pages; **Phần 6** (#51–#57) là hạ tầng sâu: phát hiện script lạ, localStorage đầy quota, cache tuyến, lưới phím 2D, tách emoji, gom đọc/ghi DOM, hàng đợi lệnh video.

Bốn phần sau cùng là lượt đọc thứ ba, dựa trên chỉ mục toàn bộ khai báo module. **Phần 7** (#58–#62) là video và upload: ước lượng băng thông, chọn bitrate, prefetch segment DASH, đọc metadata MP4 và upload tiếp tục được. **Phần 8** (#63–#70) là thuật toán thuần: Fenwick tree, vạch trục "đẹp", khoảng cách sửa chữ, PRNG có seed, heap đôi, memo nhiều khoá, thống kê cửa sổ trượt, số 64 bit và UTF. **Phần 9** (#71–#74) là thời gian, chuỗi và URL: múi giờ IANA ngay trên client, semver, auto-link và parser query kiểu PHP. **Phần 10** (#75–#82) là hạ tầng, bảo mật và hình học: popover tự lật, tiền tố chống JSON hijacking, chống lộ referrer, `setImmediate` tự viết, phát hiện tab crash, cookie DPR và che khoá trong log, Flux `waitFor`, crop và xoay sticker.

Năm phần cuối là lượt đọc thứ tư, quét tiếp khoảng 1.900 module còn lại. **Phần 11** (#83–#86) là kết nối và realtime: các tab chia nhau subdomain bằng lease, MQTT QoS1 gửi lại khi kết nối lại, cache Promise và lịch retry. **Phần 12** (#87–#91) mở bên trong Relay: giữ tham chiếu nhánh không đổi, store optimistic, chỉ mục subscription, phân trang connection và profiler kiểu middleware. **Phần 13** (#92–#95) là trình phát video: đọc EBML/WebM, stream Range tạm dừng được, bảng khoảng thời gian gắn nhãn, SourceBuffer và đồng bộ video với animation. **Phần 14** (#96–#100) là Messenger và văn bản: gom tin nhắn thành cụm, chính sách mở tab chat, phím tắt Markdown, offset code point và typeahead không nhảy. **Phần 15** (#101–#105) là canvas, bản đồ, dò tính năng trình duyệt và các bug kinh điển về locale và dispose.

**Phần 16** (#106–#109) là lượt đọc thứ năm, nhặt những module nhỏ mà các lượt trước bỏ qua: hướng chữ cho từng đoạn khi tiếng Ả Rập lẫn với tiếng Việt, nén log bằng Snappy viết bằng JS và `CompressionStream`, điều phối để nhiều video trên một trang chỉ có một tiếng, và bản `requestIdleCallback` tự viết cho trình duyệt không có.

**Phần 17** (#110–#115) là lượt đọc thứ sáu, bắt đầu từ sticker, mảng mà series chưa đụng tới: sticker động bằng sprite sheet và cách phát hiện WebP động, nút Like giữ lâu để to dần (Hot Like), bảng chọn sticker nhớ tab và danh sách gần đây. Sau đó là chuỗi luật quyết định video nào được tự phát trong feed, cách chuẩn hoá sự kiện cuộn chuột qua ba đời trình duyệt, và module sinh `@keyframes` lúc chạy.

**Phần 18** (#116–#121) là lượt đọc thứ bảy, nhặt những mảnh nhỏ dùng ở khắp nơi: chuỗi chiến lược mở gợi ý mention khi gõ @ và khi chỉ gõ một tên viết hoa, nhãn "5 phút trước" dùng chung một bộ hẹn giờ và giờ của server, một LRU hết hạn bằng một bit. Sau đó là cách Messenger định dạng `*đậm*` `_nghiêng_` bằng regex có biên và tách khối code thành bong bóng, cái khoá giữa các tab bằng `localStorage` mà Banzai dùng, và phép đổi màu da, giới tính emoji trên mảng code point.

**Phần 19** (#122–#127) là lượt đọc thứ tám: chỉ báo "đang nhập..." của chat với bộ hẹn giờ lười và một giây chờ trước khi báo, hàng đợi log sống trong RAM rồi xuống `localStorage` khi tab ẩn (kèm bốn lỗi nhỏ của bản gốc), cách rút gọn số "1,2K" mà không ra "1000K". Sau đó là bộ chặn bão log của Ads Power Editor, phép sắp xếp tự nhiên cho tên chiến dịch, và vài regex rẻ đoán người dùng có đang viết markdown không.

**Phần 20** (#128–#133) là lượt đọc thứ chín, phần lớn quanh trình phát video: lấy ảnh thu nhỏ ngay trên trình duyệt bằng cách chọn khung có JPEG dài nhất, máy ba trạng thái tự phát hiện video kẹt thay vì tin sự kiện `waiting`, và hàng đợi tải chung cho mọi video trên trang với cách tính ưu tiên bằng tổng điểm (kèm một lỗi khiến chiến lược buffer luôn trả về 1). Sau đó là đồng hồ đếm giờ xem dùng chung khi một nội dung hiện ở hai nơi, chỉ mục ngược của ô tìm bạn bè Messenger, và bộ `PromiseUtil` với `rateLimit`, backoff nhân √2 và vòng thử lại dừng khi query đã cũ.

**Phần 21** (#134–#139) là lượt đọc thứ mười, quanh bàn phím, chữ và bộ nhớ: phím tắt toàn trang theo lớp (modal mở thì phím cũ tạm nghỉ) với bộ lọc "đang gõ chữ thì thôi", regex hashtag dùng dải ký tự cho mọi hệ chữ (và một lời gọi `fromCharCode` làm lệch dải chữ Hán mở rộng), sự kiện giữa các tab qua `localStorage` (lần emit thứ hai trong cùng mili giây biến mất), ghép danh sách và thời lượng bằng mẫu dịch, sao chép có đường lùi cùng Ctrl+K kiểu Emacs, và bốn cái pool nhỏ cho object, khung hình, canvas và kích thước ảnh.

**Phần 22** (#140–#145) là lượt đọc thứ mười một, quanh những chỗ giao diện chạm vào trình duyệt: phát hiện chế độ tương phản cao bằng một ô viền hai màu (và vẽ lại sprite bằng `content: url()` vì ảnh nền bị bỏ), theo dõi kích thước phần tử bằng iframe vô hình trước khi có ResizeObserver, textarea tự giãn bằng ô gương (với một lỗi gõ nhầm tên biến), khung vùng chọn bỏ hình rộng 0 để đặt thanh công cụ nổi, thanh tiến trình giả bằng hàm mũ cùng ba chỗ gãy của `formatFileSize`, và Backspace, xoá từ, Ctrl+T trong Draft.js đếm theo đơn vị UTF-16 thay vì grapheme.

**Phần 23** (#146–#151) là lượt đọc thứ mười hai, quanh những chỗ trang web nói chuyện với trình duyệt và phần cứng: popover nằm cuối trang mà Tab vẫn đi như nằm cạnh nút mở (tắt Tab trong layer và gắn `aria-owns`), Web Push đồng bộ lại mỗi lần tải trang và hỏi tab trước khi chuyển trang qua `MessageChannel` (cùng hai lỗi nhỏ trong bộ đăng ký), xin license DRM qua EME với hai cách gọi server, dán HTML vào Draft.js bằng cách parse trong document trơ, một trình phát dời giữa nhiều chỗ hiển thị mà không phát lại từ đầu, và cache tải trước vài giây đầu của video với khoá bỏ chữ ký (và một phép cắt chỉ đúng khi đoạn đầu bắt đầu từ byte 0).

**Phần 24** (#152–#157) là lượt đọc thứ mười ba, quanh những lớp nền mà các tính năng khác đứng lên: IntersectionObserver dự phòng tự đo hình giao bằng cách đi ngược lên cây cha (với threshold sắp như chuỗi), đường dẫn hướng cho video 360 độ đứng yên rồi xoay trong 2 giây cuối và bốn nhánh chọn đích khi người xem bật lại, nhiều luồng yêu cầu trên một kết nối MQTT với lô chia đôi khi quá to (và các khung bị mất khi một khung không vừa), đọc URL theo kiểu nghi ngờ trước để chặn open redirect, ba kiểu thay đổi của thực thể trong Draft.js quyết định Backspace xoá những gì, và cửa duy nhất vào `localStorage` có chờ đồng ý cookie, ghi thử, log ai chiếm chỗ và để máy chủ quyết định dọn gì.

**Phần 25** (#158–#163) là lượt đọc thứ mười bốn, quanh những chỗ giao diện phải chờ một thứ chưa có: cache cho bảng cuộn dài tách dữ liệu theo id khỏi danh sách theo query và chỉ xin trước đúng một trang (cùng một tập "đang tải" dùng chung cho hai loại khoá), toán của carousel gói căn giữa và căn đầu cuối vào một dòng `−min(dịch tối đa, vị trí − khoảng chừa)`, menu nhảy tới vùng bằng Alt + / dựng từ landmark ARIA của chính trang (và mũi tên đếm nhầm mảng), áp lực ngược phía ghi đọc từ bản polyfill `WritableStream`, handle đăng ký realtime trả ngay trong lúc thư viện kết nối còn đang tải (và tin vẫn lọt sau khi huỷ), và bài đăng hiện ngay khi bấm Đăng với kiểu chờ chọn theo nội dung.

**Phần 26** (#164–#169) là lượt đọc thứ mười lăm, quanh những thứ chạy lặng lẽ phía sau và phải tự đếm lấy mình: âm báo tin nhắn chỉ kêu một lần dù mở nhiều tab nhờ năm khoá gần nhất trong localStorage (và chỗ đua giữa đọc và ghi), sổ timer của Quickling huỷ mọi setTimeout, setInterval, requestAnimationFrame của trang cũ khi chuyển trang mềm, đo thao tác theo kịch bản đóng bằng tên trigger (thành công, bỏ dở, lỗi, hết giờ) với lấy mẫu một lần lúc bắt đầu, tự đo tỉ lệ mất log bằng bốn bộ đếm và số thứ tự theo phiên (và chỗ công thức lệch khi mở nhiều tab), tải bảng của trình quản lý quảng cáo theo từng ô rồi gom thành request hình chữ nhật hàng × cột, và hàng đợi tải ảnh có thu nhỏ JPEG, thử lại chen lên đầu, ảnh đã huỷ vẫn lên máy chủ.

**Phần 27** (#170–#175) là lượt đọc thứ mười sáu, quanh lớp hạ tầng nằm giữa HTML và JavaScript: một bộ lắng nghe ở gốc trang đọc `rel` và `ajaxify` rồi mới tải handler khi cần, và phát lại những cú click đến trước khi vùng server render được hydrate; bộ đo độ trễ chia một sự kiện thành chờ luồng chính, chạy handler và chờ khung hình kế tiếp; dựng URL từ mẫu route có khai báo kiểu cho từng tham số; gắn token chống CSRF chỉ cho đúng miền, không cho CDN, và chặn `../` trên chuỗi gốc; gom ngữ cảnh log từ thuộc tính `data-*` dọc cây DOM, nhảy qua `data-ownerid` khi menu nằm ở chỗ khác; và định dạng ngày theo khoảng thời gian (hôm nay, tuần này, năm nay…) với ký hiệu kiểu PHP.

**Phần 28** (#176–#181) là lượt đọc thứ mười bảy, quanh những phần đo đạc và sắp xếp ít ai để ý: một sổ ghi các thanh cố định ở bốn cạnh màn hình để cuộn tới phần tử mà không bị thanh xanh che, giữ phần tử trong tầm nhìn với khoảng đệm; ghép từng entry Resource Timing với request của ứng dụng bằng URL và khoảng thời gian bao nhau; cài đặt giữ hai bản (hiển thị và đã xác nhận), gửi từng request một, lỗi thì quay về và bỏ cả hàng, bỏ qua tiếng vọng realtime của chính tab; TimeSlice gắn ngữ cảnh cho callback bất đồng bộ để biết nó sinh ra từ cú click nào; cắt bớt hai danh sách cho thanh bên vừa màn hình rồi mới cho tự cuộn; và số liệu một phiên tìm kiếm với query chưa bị xoá lùi, lịch sử giới hạn theo ký tự và id request theo tiền tố dài nhất.

**Phần 29** (#182–#187) là lượt đọc thứ mười tám, quanh dữ liệu có thời gian và trạng thái có thể quay lui: đọc marker của file JPEG để lấy kích thước, EXIF, XMP mà không giải mã điểm ảnh rồi đoán ảnh có phải ảnh 360 không; một store giữ lịch sử từng action để quay lui về một mốc, xếp hàng action mới trong lúc xem lại rồi phát lại; ghi chú đo lường chia theo kiểu chuỗi, tập, danh sách, số đếm với một bản rỗng cho phiên không lấy mẫu; trạng thái của Messenger ghi thành URL và đọc ngược ra đúng như cũ; đếm năm, tháng, ngày giữa hai ngày với phép cộng tháng kẹp về cuối tháng; và chấm xanh online tự tắt nhờ một hẹn giờ cho mỗi người, với lần hoạt động cuối chỉ tiến lên.

**Phần 30** (#188–#193) là lượt đọc thứ mười chín, quanh chuyển động và thứ tự thời gian trên giao diện: chuỗi hoạt ảnh trừ đi độ trễ của khung hình để bước sau bắt đầu đúng lịch, có hẹn giờ kết thúc ghi giá trị cuối khi tab bị dừng rAF và nhường quyền khi người dùng tự cuộn; đại số của hàm easing (phản chiếu, ghép vào ra, ghim hai đầu) và vì sao back lùi gần 10%; đổi `:)` thành emoji chỉ khi đứng riêng và con trỏ đã đi qua, với lookaround thay cho regex ăn mất khoảng trắng; thanh tua video giữ vị trí kéo cho tới khi video thật sự tua xong; khoảng ngày có preset, kỳ so sánh cùng độ dài và tháng trước không ra khoảng rỗng ở cuối tháng; và bộ đếm phụ thuộc chạy hàm khi đủ nhiều sự kiện, tách điều kiện bền với thoáng qua, cùng ba kiểu giữ sự kiện của Arbiter.

**Phần 31** (#194–#199) là lượt đọc thứ hai mươi, quanh những thứ nhỏ mà trang dựa vào hằng ngày: gói đường dẫn các nút theo dõi lượt bấm vào một chuỗi tự tách được, không cần dấu phân cách; máy trạng thái đo độ trễ realtime bằng hai vòng gửi nhận và ghi lại sự kiện tới muộn; vùng chọn ngược qua nhiều lá của Draft.js bằng collapse rồi extend, và đường lùi khi trình duyệt không có extend; giải mã ảnh mã hoá ngay trong trình duyệt, với khoá bị gỡ khỏi URL trước khi tải nên không tới CDN; hàng đợi nhấp nháy tiêu đề tab với số tin dùng chung giữa các tab; và cây hai tầng mà Draft.js dựng cho mỗi khối chữ, đúng nhờ metadata ký tự dùng chung một đối tượng.

**Phần 32** (#200–#205) là lượt đọc thứ hai mươi mốt: gõ bằng bộ gõ trong Draft.js, để trình duyệt tự sửa DOM trong lúc gõ ghép rồi chép chữ của từng lá vào mô hình sau 20 ms; đổi vùng chọn của trình duyệt thành hai con số để giữ con trỏ qua một lần ghi lại chữ; kho dữ liệu theo khoá chạy hàm khi có đủ khoá, cùng bộ tải gom mọi id còn thiếu vào một yêu cầu; gửi tín hiệu bằng một ảnh sau khi trang load xong, và iframe trống để ảnh không giữ sự kiện load; cất `href` khi rê chuột để thanh chat không hiện địa chỉ link; và bộ lọc chạy lúc URI thành chuỗi, cho cùng một bản JavaScript chạy ở địa chỉ .onion.

**Phần 33** (#206–#211) là lượt đọc thứ hai mươi hai: chia bề rộng dock chat giữa các khung chat và nút ghim theo một chuỗi luật, với nút nhân viên chỉ được lớn lên và việc đo chờ tới khi thoát toàn màn hình; đổi khoá cả cây khối Draft.js mà các liên kết cha, con, anh em vẫn khớp, bằng cách đọc từ bản gốc và ghi vào bản đang sửa; đếm các tương tác đang diễn ra với trình phát video để quyết định khi nào ẩn thanh điều khiển; chẩn đoán vì sao một kết nối MQTT không nhận được gì bằng các bộ đếm có tên theo từng nguyên nhân; giữ chỗ đọc khi nội dung phía trên đổi chiều cao; và khung xem ảnh vừa màn hình cùng cách chọn bản ảnh vừa đủ nét theo `devicePixelRatio`.

**Phần 34** (#212–#217) là lượt đọc thứ hai mươi ba: một túi gom mọi đăng ký (sự kiện, timer, subscription) để huỷ cùng lúc, kể cả thứ được thêm vào sau khi túi đã đóng; câu tìm kiếm có cấu trúc của Facebar, nơi chữ thường và thực thể nằm cạnh nhau, cùng khoá cache có thể trùng giữa hai thực thể cùng tên; lịch chạy quảng cáo theo giờ trong tuần, gộp khoảng trong từng ngày rồi gom các ngày giống nhau; kiểu giờ trong ngày không có ngày, cộng qua nửa đêm và khoảng giờ qua đêm; danh sách bạn do máy chủ xếp hạng sẵn mà thứ hạng chỉ còn tính khi trạng thái chưa đổi; và con trỏ lật ảnh trên một cửa sổ album, nhìn trước bốn ảnh và chỉ được lố một ô.

**Phần 35** (#218–#223) là lượt đọc thứ hai mươi tư: một request nhận về nhiều phản hồi nối tiếp nhau qua luồng `fetch` có dấu phân cách, với iframe làm đường lui khi không dựng được luồng `fetch`; giới hạn góc xoay và góc nghiêng cho ảnh 360 không chụp trọn vòng, kể cả chỗ bản gốc tính lệch; ghi nhiều thuộc tính style một lần qua `cssText` và vì sao số 0 bị bỏ qua; cầu `postMessage` giữa các iframe có một bản giả chạy sớm để gom tin nhắn trước khi bản thật tải xong; module tải lười giữ mức ưu tiên và một tham chiếu dùng chung cho mỗi id; và cây đoạn thời gian dựng từ mốc Resource Timing, cùng cái bẫy khi cấu hình dùng chung bị sửa trong vòng lặp.

**Phần 36** (#224–#229) là lượt đọc thứ hai mươi lăm: đổi giờ địa phương thành mốc thời gian khi giờ ấy rơi vào chỗ hở (không tồn tại) hay chỗ chồng (có hai lần) quanh lúc đổi giờ mùa hè; xoá một vùng chọn trong cây khối của Draft.js, với các khối anh em bị nối lệch và khối con bị bỏ rơi; cửa sổ tua lại của video trực tiếp và cờ "đang xem lại" bật tắt ra sao; kiểm tra phần tử hiện ra khi cuộn, cùng bộ lắng nghe không được gắn lại sau khi reset; cây quyết định khi dán vào Draft.js và hai chỗ `isImage` với `indexOf` làm lệch hướng; và bộ đếm thời gian tự thân dùng ngăn xếp tự tạm dừng bộ đếm cha, kèm nhãn quy trách nhiệm đi theo callback bất đồng bộ.

**Phần 37** (#230–#235) là lượt đọc thứ hai mươi sáu: menu chọn kiểu cũ nhấc danh sách ra khỏi khung cuộn, giữ một `<select>` ẩn đồng bộ để form vẫn gửi được, và đóng menu khi khung cha cuộn; sổ ghi đường đi điều hướng gồm trang hiện tại, các lớp phủ và điểm bấm, lưu vào sessionStorage cho lần tải sau, với bản ghi quá hạn bị xoá nhưng vẫn được dùng; chia chiều rộng cột bảng theo flexGrow bằng một nồi còn lại cho tổng khớp từng pixel, và phần dư của nhóm cột không tới được cột con; popup mở giữa cửa sổ cha rồi tự đổi kích thước theo nội dung, nhưng không bao giờ hẹp lại; nguồn dữ liệu danh sách bất biến tính sẵn dirty bit theo id hàng, đặt cạnh key React theo vị trí làm hàng hiện nội dung cũ; và gọi API phân trang có thử lại, mỗi lần lỗi chia đôi limit, với số lượt là tổng số lần gọi.

**Phần 38** (#236–#241) là lượt đọc thứ hai mươi bảy: nhãn "x phút trước" tự tính lần đổi chữ kế tiếp để một timer dùng chung chỉ thức dậy đúng lúc, có sàn 60 giây và tự dừng khi không còn nhãn nào cần đổi; cổng quyết định có báo tin nhắn hay không, xếp các điều kiện chặn theo thứ tự rồi mới chọn thông báo desktop hay chỉ âm báo, với giới hạn số lần báo cho mỗi cuộc trò chuyện; chuỗi nguồn cho một request Relay đi từ dữ liệu tải trước sang cache rồi mới tới mạng, nguồn sau chỉ chạy khi nguồn trước rỗng, mutation xoá cache; Graph API thử lại theo phương thức: GET được thử lại, POST chỉ khi được đánh dấu là thử lại được, DELETE không bao giờ, mỗi lần một xref mới, lùi theo luỹ thừa hai; danh sách bình luận giữ các trang đã tải kèm cờ ẩn hiện và số đếm hai phía, nút "Xem thêm" suy ra từ số đếm; và id cuộc trò chuyện mang kiểu trong chuỗi, nhóm tạo ở client giữ id tạm, bảng hai chiều nối id client với id server ngay ở cửa vào.

**Phần 39** (#242–#247) là lượt đọc thứ hai mươi tám: con số đỏ trên biểu tượng thông báo được ghi lại mỗi lần đổi kèm thời điểm, để log lượt bấm dùng số người dùng đã thấy lúc bấm, với mốc bấm đầu tiên ghi từ trước khi JS tải xong và việc đánh dấu đã xem báo sang các tab khác; danh sách bình luận so ảnh chụp trước với ảnh chụp sau để suy ra bình luận vừa tạo (đếm bình luận đang chờ chứ không đếm độ dài), vừa xoá (trừ lúc tải lại cả danh sách), id tạm vừa có id thật, bình luận vừa ẩn hoặc hiện lại; tìm trong một cuộc trò chuyện kẹp chỉ số kết quả, tải thêm khi bước quá phần đã có, và xin dư một tin mỗi phía ngữ cảnh để biết còn tin hay không; cửa sổ cuộc gọi bắt tay với tab chính bằng hai nonce, đổi nonce sau mỗi lần bắt tay và phát lại hàng chờ tín hiệu theo khoá; bộ chọn ngày ba ô cho điền dần, kẹp theo từng tầng năm, tháng, ngày (kèm một lỗi khi giới hạn dưới và trên cùng năm) và mốc trên lúc loại trừ lúc bao gồm; và interaction trace được chọn theo cách phiên ghi bắt đầu rồi dàn phẳng thành các khối START, END, POINT trên một trục thời gian, có thêm bước xuất định dạng Trace Event.

**Phần 40** (#248–#253) là lượt đọc thứ hai mươi chín: luồng đăng bài có video gộp trạng thái từng video bằng cờ chỉ bật cộng thứ tự ưu tiên, chỉ tạo logger thật khi bài còn video, ghi mỗi sự kiện của luồng một lần và ghi huỷ khi tab đóng (kèm một lỗi làm lần đăng thứ hai không được ghi); bản tóm tắt cuộc gọi ghi mốc báo hiệu một lần, tách giờ thật với thời gian gọi cộng dồn qua lần tải lại, có phiên bản JSON, ghi xuống localStorage bằng phép so trước ghi sau và để trang mở sau gửi bản mồ côi; gửi video từng phần tính timeout từ tốc độ của phần trước, chỉ đo khi server nhận đủ và chia đôi phần khi timeout, với ba bộ đếm thử lại reset theo luật riêng; đọc URL theo bảng kiểu của route khớp mẫu đường dẫn, ép tham số theo ngữ pháp tên kiểu đệ quy và chỉ ra ba chỗ ép lỏng; cổng chuyển dần việc đăng bài sang GraphQL quyết định theo tham số khác rỗng của từng yêu cầu bằng danh sách chặn hoặc danh sách cho phép, đếm lý do mỗi lần từ chối (kèm một lỗi so id với chính nó); và ô tìm emoji gắn hậu tố vào khoá chỉ mục để tránh đụng prototype, xếp theo ba tầng và chỉ nạp vừa đủ danh mục cho màn hình đầu.

**Phần 41** (#254–#259) là lượt đọc thứ ba mươi: lịch sử debug của trình phát video ghi từng thuộc tính theo cách rẻ nhất cho nó (giữ nguyên, chỉ ghi khi đổi, theo khoá, hay chỉ ghi phần thêm vào cuối) rồi tua lùi và tiến từ một ảnh chụp cuối; bộ lọc lỗi đếm theo cửa sổ trượt cho từng dấu vân tay, gắn trọng số cho lỗi được gửi để bù phần bị bỏ và dọn những dấu không chạm tới; video chuyển sang chế độ dự phòng khi tải quá lâu nhưng hoãn việc đó lúc tab không hoạt động, kèm một cờ khởi tạo nuốt mất lần dự phòng; trục số thử số vạch giảm dần tới khi nhãn rút gọn không trùng nhau, kèm cách nới miền theo độ lớn; cache LRU bằng danh sách liên kết đôi có hai nút canh xoá cả cache trong O(1) bằng số thế hệ và gỡ nút cũ một cách lười; và đoạn chữ nhiều nút được cắt cho vừa N dòng bằng tìm nhị phân trên chiều cao đo được, lùi dần từ nút cuối.

**Phần 42** (#260–#265) là lượt đọc thứ ba mươi mốt: payload server mang những object đánh dấu (module, tài nguyên lười, phần tử DOM, đếm lần ghi một lần cho mỗi id) được hồi sinh từ lá lên gốc thành giá trị thật; một lời chờ "phần tử đã vào DOM" dùng chung một MutationObserver, tự tắt khi hết việc, kèm một lỗi xoá khỏi mảng trong lúc duyệt làm bỏ sót callback; Draft.js kiểm tra cây khối bằng bất biến cha con và anh em từng khối, rồi đi từ khối đầu để chắc cây liền một mảnh, có tập đã thăm để không lặp vô hạn; engine animation đếm khung, đổi khoảng trống giữa hai khung thành số khung rớt xếp vào bốn ngăn, trừ thời gian tạm dừng và chỉ gửi log ở lượt chạy 1, 2, 4, 8; hàm gộp sâu bắt chọn cách gộp mảng, chặn ở độ sâu 36 và cái bẫy khoá __proto__ đổi prototype của object đích; và dispatcher Flux chỉ gọi store khi có component đăng ký tường minh, với cái bẫy waitFor vào store chưa đăng ký.

**Phần 43** (#266–#271) là lượt đọc thứ ba mươi hai: ảnh 360 độ giữ số WebGL context dưới giới hạn bằng một pool canvas theo nhóm, đầy thì báo người giữ lâu nhất dừng vẽ rồi giao lại chính canvas đó; một hàm ghi lại nơi còn gọi code cũ kèm chuỗi component đang render và chỉ giữ hình dạng của object; response mang theo danh sách lệnh DOM tìm phần tử quanh chỗ người dùng bấm, với lệnh eval và lỗi một lệnh làm dừng cả loạt; bảng route tự sắp bằng cách so từng đoạn regex đã dịch, chữ cố định trước số, số trước chữ, kèm lỗi chỉ đổi dấu chấm đầu tiên; fbt thay token mà không lặp dấu câu và chèn phần tử React bằng một ký tự đánh dấu; và khoá cache từ props so mảng theo nội dung, object theo danh tính, với case NaN không bao giờ khớp.

**Phần 44** (#272–#277) là lượt đọc thứ ba mươi ba: hai hàm so sâu đứng cạnh nhau, một so mảng theo vị trí, một so như tập hợp có đếm, cùng coi mọi Map và mọi Date là bằng nhau; debounce có chế độ chạy đầu với khoảng chặn tự kéo dài và isPending vẫn đúng khi không còn gì sẽ chạy; JSON-RPC dùng chung một lớp cho trang và iframe ứng dụng, với hàm vừa return vừa resolve sinh hai trả lời; cắt chữ làm hai mà lùi về đầu mention hay link, trừ khi range chồng nhau; ô nhập "5:00 phút" của luật bản quyền video kiểm từng phím và biến "1.30" thành một phút; và hook state lưu localStorage chỉ ghi khi có cờ đã sửa, không đọc lại khi đổi khoá, xoá sạch storage khi đầy.

**Phần 45** (#278–#283) là lượt đọc thứ ba mươi bốn: hai trang bình luận của một video trộn theo giây trong video bằng hai con trỏ, nhưng bình luận thiếu giây lúc bị bỏ lúc được giữ tuỳ vị trí; plugin lặp video đếm số lần phát, đọc trạng thái plugin khác qua sổ tuỳ chọn, và có một cờ "đang lặp" lệch với việc thật; tin realtime của cuộc trò chuyện chưa tải được giữ tới khi thread về, nhưng hàng chờ chung có thể để tin mới vượt tin cũ; câu trả lời mẫu của Trang có ô {{tên}} là entity IMMUTABLE khi soạn, còn phép thay bằng String.replace hỏng với ký hiệu $ và khoá trên prototype; store Flux được đổi thành Promise bằng cách đăng ký trước rồi mới đọc, với hai trường hợp treo mãi; và mười bốn hàm sắp xếp viết sẵn, trong đó hàm chuỗi có null trả 1 cho hai giá trị null.

**Phần 46** (#284–#289) là lượt đọc thứ ba mươi lăm: một cử chỉ vừa bấm vừa kéo được phân biệt bằng ngưỡng vài pixel, nhưng khi bên dùng từ chối kéo thì mỗi lần chuột nhích lại bị hỏi lại và thả ra vẫn thành click; thời lượng dịch vụ được tách thành năm, tháng, ngày bằng tháng trung bình, nên 365 ngày thành "11 tháng 30 ngày" và có khoảng cả năm biến mất; ảnh 360 trong bảng tin tự lia theo vị trí cuộn, với một lỗi dấu ở phía trái làm góc đi hình chữ V; dòng "đã thu hồi một tin nhắn" chọn tên theo hai thứ tự khác nhau cho khung chat và danh sách; mốc phụ đề được định dạng qua new Date nên mất phần giờ, còn ".5" bị đọc thành 5 ms; và hàm chuyển khối trong cây Draft.js chèn "trước" lệch một ô trong danh sách con.

**Phần 47** (#290–#295) là lượt đọc thứ ba mươi sáu: bộ phát sự kiện dùng chung vẫn gọi các listener còn lại sau khi một listener xoá hết, mất "listener hiện tại" khi phát lồng, và để đăng ký cũ gỡ nhầm đăng ký mới; nhãn giờ hẹn của tiệm lấy ngày theo múi của tiệm nhưng giờ theo máy người xem, và so múi bằng tên viết tắt như "CST"; ô hạn dùng thẻ tự thêm dấu gạch nên không xoá được, "4/27" thành "42/7", còn mã số thuế nhận cả dấu "|"; bộ đọc tham số điều hướng biến dữ liệu hỏng thành false và lọc mất số 0 khỏi mảng; phép so vùng nhắm quảng cáo gom ghim theo ô 0,001 độ nên thêm ghim thứ hai không bật nút Lưu; và hàm tự đọc ISO 8601 mất một mili giây qua số thực, cuộn "2026-1-5" sang tháng 3 năm sau và lặng lẽ coi thiếu múi là UTC.

**Phần 48** (#296–#301) là lượt đọc thứ ba mươi bảy: hàm đóng băng sâu đệ quy mãi khi state có vòng, ném lỗi gặp mảng byte và để Map, Date vẫn sửa được, còn cập nhật sâu không chia sẻ được nhánh không đổi; vector toạ độ mang nhãn hệ nhưng cộng ngược thì đánh mất hệ, trừ chuột cho nút lệch đúng một lần cuộn và gõ nhầm tên hệ thì im lặng; placeholder nghe phím nên cắt, dán bằng menu, tự điền hay gán bằng JS đều để gợi ý sai; ô chọn tệp thay bằng bản clone để chọn lại cùng tệp nên mất trình nghe và rác DOM; bộ chặn bôi đen theo vùng không miễn ô soạn thảo, dừng ở shadow DOM và gỡ hai lần là trừ hai lần; và lớp kích thước của trình phát Keyframes sàn 99,999 thành 99, để cao bằng 0 làm chiều rộng sụp về 0, kéo méo không báo và đọc devicePixelRatio đúng một lần.

**Phần 49** (#302–#307) là lượt đọc thứ ba mươi tám: hàm gom tệp từ thư mục được thả đọc đúng từng lô của readEntries nhưng để một tệp lỗi làm Promise treo mãi, mất đường dẫn và có nhánh truyền mảng vào new Promise; dòng chữ "Dừng lại!" chống Self-XSS trong console đoán hỗ trợ %c bằng window.chrome, cắt dòng bằng regex không biết tiếng Nhật và ném lỗi khi đoạn dài hơn hình vẽ; kết quả dịch của fbt giả làm chuỗi để báo mỗi lần bị viết hoa hay cắt, nhưng thiếu length, để dấu + lọt qua và còn giữ contains; lớp che mờ bốn tấm div tính theo document nên không theo phần tử sticky, cho chiều rộng âm và hiện đường kẻ ở mép lẻ; cấu hình tooltip đọc delay="0" thành 1000 ms, để offsetY là chuỗi và dùng || nên không tắt được cờ; và cookie lịch sử ngôn ngữ xoá trùng chỉ khi kề nhau, gọi slice rồi bỏ kết quả, phình tới 4096 byte rồi đứng yên.

**Phần 50** (#308–#313) là lượt đọc thứ ba mươi chín: request khác origin gọi callback hai lần khi status không phải 200 vì hai cờ chặn lặp tách rời, còn đổi tham số của nơi gọi và so method phân biệt hoa thường; hook đo lượt xem trọn vẹn chờ đủ hai góc trên và dưới nhưng phần tử cao hơn màn hình với ngưỡng thưa không bao giờ bắn; menu mở khi rê chuột nuốt mọi click trong 250 ms, nên khe 8 px đóng menu và cú chọn nhanh bị bỏ; hai behavior đóng popover khi cuộn đo khung của popover chứ không đo nút mở, nên popover portal ra ngoài đóng ngay ở lần cuộn đầu; menu chọn một và chọn nhiều cho bỏ chọn mục bị khoá, setValue luôn phát change và getSelection đổi kiểu theo chế độ; và hàm đổi ô nhập thường sang Draft.js cộng độ dài khối mà quên ký tự xuống dòng, nên con trỏ lệch một ký tự mỗi dòng và về đầu khi đang ở cuối.

**Phần 51** (#314–#319) là lượt đọc thứ bốn mươi: sổ vùng trang tìm vùng con bằng cách hỏi DOM lúc huỷ, nên popup đã portal ra ngoài bị bỏ sót, feed 200 bài tốn hơn hai vạn lần hỏi và một hàm dọn lỗi chặn cả cây; mixin behavior đóng id lên chính hàm khởi tạo, nên lớp con bật sau lớp cha bị coi là lớp cha; mixin nối nhiều store gom mọi lần báo đổi về một setImmediate nhưng không huỷ khi gỡ và luôn đẩy state, còn getAll giữ nguyên Map khi các khoá đang xem không đổi; thông báo desktop thay nhau theo tag nhưng sự kiện close của thông báo cũ xoá mất mục của thông báo mới; nháp ô soạn bài đưa tệp tải dở về trạng thái mới nhưng mất id và đổi GIF thành FILE; và bộ cập nhật số bình luận chỉ sửa chuỗi số trơn, nên "1,2K" đứng yên còn số cấp một bị trừ theo tổng.

**Phần 52** (#320–#325) là lượt đọc thứ bốn mươi mốt: hàm ghép ô soạn thành chuỗi gửi lên server chỉ thoát "@[" lần đầu trong mỗi đoạn, quên cộng dấu cách vừa chèn vào độ lệch, và đo độ lệch bằng UTF-16 lẫn với offset đo bằng code point; bộ nhớ snapshot của debugger đổi sức chứa bằng cách cộng thẳng vào length nên thu nhỏ thì mất các bản mới nhất; isSupported của API toàn màn hình hỏi typeof function cho một thuộc tính boolean, và bốn tên sự kiện làm một lần đổi gọi người nghe hai lần; giới hạn rendition lùi về phần tử cuối danh sách và gom về một bản khi video chưa có điểm MOS; regex kiểm link từ chối %20 nhưng nhận a..b.com; và Draft.js chọn kiểu chữ hiện tại từ ký tự đứng trước con trỏ hoặc ký tự đầu vùng chọn, với kiểu chờ sống qua Enter.

| # | Kỹ thuật | Mang về được gì |
| --- | --- | --- |
| 1 | [Dùng chung IntersectionObserver](/blogs/facebook-shared-intersection-observer) | 1 observer cho hàng trăm element, infinite scroll không gọi API trùng |
| 2 | [useViewportDuration](/blogs/facebook-use-viewport-duration) | Đo thời gian người dùng thực sự xem một bài, kèm lý do ẩn |
| 3 | [Preload khi hover](/blogs/facebook-preload-on-hover) | Tải trước code + data trước khi click, và bẫy 300ms của Suspense |
| 4 | [Toast manager](/blogs/facebook-toast-manager) | Store ngoài React, hàng đợi, dừng đồng hồ khi hover/focus |
| 5 | [Network heartbeat](/blogs/facebook-network-status-heartbeat) | Biết online/offline thật bằng heartbeat có backoff |
| 6 | [ErrorGuard](/blogs/facebook-error-guard) | Bắt lỗi kèm ngữ cảnh, một pipeline cho mọi loại lỗi |
| 7 | [Batch logger (Banzai)](/blogs/facebook-batch-logger) | Gom log theo lô, ưu tiên, gửi bằng sendBeacon khi rời trang |
| 8 | [Focus trap](/blogs/facebook-focus-trap) | Giữ focus trong dialog, Esc chỉ đóng lớp trên cùng |
| 9 | [Mẹo `calc(… * 9999)`](/blogs/facebook-css-9999-trick) | Style theo kích thước container chỉ bằng CSS |
| 10 | [Thanh cuộn CSS 3D](/blogs/facebook-css-3d-scrollbar) | Thanh cuộn tuỳ biến chạy trên compositor |
| 11 | [Modal cuộn bằng window](/blogs/facebook-document-scroll-modal) | Mở/đóng modal mà trang nền giữ đúng vị trí cuộn |
| 12 | [Popover, tooltip, hovercard](/blogs/facebook-popover-tooltip) | Định vị, tự lật, tooltip nhóm, hovercard xuyên portal |
| 13 | [Pressable](/blogs/facebook-pressable) | Primitive nút/link: press-out, focus-visible, Ctrl+click |
| 14 | [Tab "Xem thêm" + sticky header](/blogs/facebook-priority-tabs-sticky-header) | Gom tab thừa và biết header đang dính mà không đo bằng JS |
| 15 | [Mẹo hình ảnh](/blogs/facebook-visual-tricks) | Avatar khoét mask, gradient chat, skeleton tiết kiệm CPU |
| 16 | [Khung chat không giật](/blogs/facebook-chat-scroller) | Dính đáy, giữ chỗ khi tải tin cũ |
| 17 | [Bố cục collage ảnh](/blogs/facebook-photo-collage-layout) | Chấm điểm bố cục theo độ cắt xén, cắt theo focal point |
| 18 | [Keep-alive tab](/blogs/facebook-keep-alive-tabs) | Quay lại tab là thấy ngay nguyên trạng thái |
| 19 | [Visual Completion](/blogs/facebook-visual-completion) | Tự đo Speed Index và thời điểm tương tác render xong |
| 20 | [Router SPA bền bỉ](/blogs/facebook-spa-router-resilient-loading) | Tự reload đúng lúc, tải JS/CSS có retry và ngắt mạch |
| 21 | [Smart Compose](/blogs/facebook-smart-compose-ghost-text) | Gợi ý chữ mờ khi gõ, không làm phiền người gõ nhanh |
| 22 | [MQTT trong trình duyệt](/blogs/facebook-mqtt-in-browser) | Codec nhị phân, tự chuyển sang long-poll khi WebSocket hỏng |
| 23 | [Bitmap 64 giây](/blogs/facebook-time-spent-bitmap) | Đo thời gian dùng thật bằng bitmap, lấy mẫu theo user |
| 24 | [Reaction nhấn giữ rồi trượt](/blogs/facebook-reaction-press-slide) | Chọn bằng cách trượt ngón tay, chặn click nhầm |
| 25 | [Tìm kiếm gấp dấu](/blogs/facebook-search-diacritics-tokenize) | Gấp dấu, phiên âm, highlight đầu từ an toàn |
| 26 | [Ring buffer cho trace](/blogs/facebook-trace-ring-buffer) | Biết trace nào đã mất log khi buffer tràn |
| 27 | [Engine animation JS](/blogs/facebook-keyframes-loop-cubic-bezier) | Một vòng rAF dùng chung, tự giải cubic-bezier |
| 28 | [Bootloader](/blogs/facebook-bootloader-bitmap-consistency) | Bitmap tài nguyên đã tải, chỉ reload khi module đang dùng đổi |
| 29 | [Click của screen reader](/blogs/facebook-virtual-cursor-detection) | Nhận biết click do trình đọc màn hình tạo ra |
| 30 | [Prefetch theo chất lượng mạng](/blogs/facebook-network-aware-prefetch) | Mạng càng kém càng tải trước xa, đoán hạng thiết bị |
| 31 | [Hàng đợi gửi tin](/blogs/facebook-ordered-send-queue) | Giữ đúng thứ tự tin nhắn khi mạng chập chờn |
| 32 | [ApiBatcher](/blogs/facebook-api-batcher) | Gộp các lời gọi API trong cùng một tick |
| 33 | [Resize ảnh trong pool worker](/blogs/facebook-jpeg-resize-worker-pool) | Thu nhỏ ảnh trước khi upload, worker chết thì tạo lại |
| 34 | [Crop theo nhiều khuôn mặt](/blogs/facebook-face-aware-crop) | Cửa sổ crop giữ nhiều mặt nhất, đổi toạ độ khi xoay |
| 35 | [Kéo-thả không nhấp nháy](/blogs/facebook-flicker-free-drag-drop) | Đổi chỗ theo mép, overlay thả file đếm enter/leave |
| 36 | [Bốn tiện ích UI](/blogs/facebook-ui-utility-hooks) | Fade không kẹt, sự kiện dính, callback huỷ được, sentinel không kẹt |
| 37 | [Cookie, hash lỗi, chuột dừng](/blogs/facebook-small-infra-cookie-hash-idle) | Một bảng chính sách cho mọi cookie |
| 38 | [Đồng bộ tin nhắn theo seqID](/blogs/facebook-messenger-sync-seqid-gaps) | Phát hiện lỗ seqID, fetch bù theo từng tầng |
| 39 | [OTID sinh ở client](/blogs/facebook-otid-client-snowflake) | ID tin nhắn kiểu Snowflake, tự sắp theo thời gian |
| 40 | [QPL và RTT gửi tin](/blogs/facebook-qpl-send-rtt) | Lấy mẫu từ lúc bắt đầu, đo gửi tin đầu-cuối |
| 41 | [Bộ điều phối request](/blogs/facebook-request-dispatcher-modes) | Bảy chế độ gộp và chống trùng theo endpoint |
| 42 | [Thread list và presence](/blogs/facebook-threadlist-ranged-presence) | Phân trang theo mốc thời gian, cookie có version |
| 43 | [Composer dạng plugin](/blogs/facebook-plugin-composer) | Plugin tự đăng ký reducer và bước kiểm tra trước khi đăng |
| 44 | [Thanh toán bất đồng bộ](/blogs/facebook-async-checkout) | Subscribe trước khi charge, poll dự phòng |
| 45 | [Validate số thẻ](/blogs/facebook-card-validation) | Sửa lỗi gõ, dải BIN, Luhn |
| 46 | [Lịch chọn khoảng ngày](/blogs/facebook-range-calendar-a11y) | Bo góc dải chọn, phím đủ bộ, RTL |
| 47 | [Giờ mở cửa theo tuần](/blogs/facebook-weekly-hours-intervals) | Khoảng qua đêm, gộp khoảng, lấy phần bù |
| 48 | [Tiến độ đăng realtime](/blogs/facebook-realtime-publish-snapshot) | Giữ event chờ snapshot, watchdog chuyển sang REST |
| 49 | [Tiền tệ theo đơn vị nhỏ nhất](/blogs/facebook-currency-minor-units) | Định dạng và ô nhập tiền không làm tròn sai |
| 50 | [Sửa hàng loạt, seen/read 2 bit](/blogs/facebook-bulk-edit-seen-bits) | Empty/Uniform/Mixed, XOR để biết bit nào đổi |
| 51 | [Phát hiện hook hàm native](/blogs/facebook-native-hook-detection) | Biết script lạ nào đã bọc API trình duyệt |
| 52 | [localStorage đầy quota](/blogs/facebook-quota-aware-storage) | Tự dọn nửa entry cũ nhất rồi ghi lại |
| 53 | [Cache tuyến](/blogs/facebook-route-cache-prefetch) | Server phân giải route, client chờ sẵn promise |
| 54 | [Lưới phím mũi tên 2D](/blogs/facebook-focus-table-grid) | Ô gộp cột, RTL, roving tabindex, focus không cuộn |
| 55 | [Tách cụm emoji](/blogs/facebook-emoji-segmentation) | Máy trạng thái so với Intl.Segmenter |
| 56 | [Đọc trước ghi sau](/blogs/facebook-read-then-write-dom) | Tránh layout thrashing, con tự biết vị trí |
| 57 | [Hàng đợi lệnh video](/blogs/facebook-video-command-queue) | Nén play/pause/seek, stream sắp lại chunk |
| 58 | [Ước lượng băng thông EWMA](/blogs/facebook-bandwidth-ewma-estimator) | Loại outlier, nhớ băng thông qua phiên |
| 59 | [ABR theo độ tự tin](/blogs/facebook-abr-playback-confidence) | Chọn bitrate theo độ tự tin phát, cắt bậc theo MOS |
| 60 | [Segment DASH dự đoán](/blogs/facebook-dash-predicted-segments) | Prefetch segment từ manifest, parse hộp sidx |
| 61 | [Metadata MP4/MOV](/blogs/facebook-mp4-metadata-client) | Đọc thông tin video ngay trên client, trước khi upload |
| 62 | [Upload tiếp tục được](/blogs/facebook-resumable-upload) | Offset, hash chống trùng, phát hiện treo |
| 63 | [Fenwick tree](/blogs/facebook-fenwick-weighted-random) | Rút thăm có trọng số và offset dòng trong O(log n) |
| 64 | [Vạch trục "đẹp"](/blogs/facebook-nice-axis-ticks) | Bước 1/2/5 × 10^k, vạch thời gian theo đơn vị lịch |
| 65 | [Damerau-Levenshtein](/blogs/facebook-damerau-levenshtein) | Khoảng cách sửa chữ theo dải chéo, tự sửa tên gõ sai |
| 66 | [PRNG có seed](/blogs/facebook-seeded-prng-sampling) | Shuffle tái lập được, lấy mẫu trace ổn định |
| 67 | [Heap đôi](/blogs/facebook-dual-heap-buffer-set) | Tái dùng vị trí DOM trong danh sách ảo |
| 68 | [Memo nhiều khoá](/blogs/facebook-multikey-memo-interning) | Map/WeakMap lồng nhau, interning object |
| 69 | [Thống kê cửa sổ trượt](/blogs/facebook-moving-stat-intervals) | Trung bình động, đại số khoảng thời gian |
| 70 | [Int64 và UTF](/blogs/facebook-int64-utf-codepoints) | Số 64 bit từ hai số 32 bit, offset theo code point |
| 71 | [Múi giờ IANA trên client](/blogs/facebook-client-iana-timezone) | Engine múi giờ tự viết, phát hiện đồng hồ lệch |
| 72 | [Semver range](/blogs/facebook-semver-range) | Tự cài so khớp phiên bản `^`, `~`, khoảng |
| 73 | [Auto-link, cắt chữ an toàn](/blogs/facebook-autolink-safe-truncate) | Không chặt đôi URL, giới hạn LaTeX lồng nhau |
| 74 | [Parser query kiểu PHP](/blogs/facebook-php-query-serializer) | `a[b][]=1` mà không bị prototype pollution |
| 75 | [Popover tự lật](/blogs/facebook-popover-auto-flip) | Chọn hướng có phần tràn nhỏ nhất, mũi tên theo RTL |
| 76 | [Tiền tố `for(;;)`](/blogs/facebook-csrf-prefix-streaming) | Chống JSON hijacking, parse phản hồi streaming |
| 77 | [Referrer và linkshim](/blogs/facebook-referrer-linkshim-url-scrub) | Không lộ URL riêng tư, xoá token khỏi thanh địa chỉ |
| 78 | [setImmediate tự viết](/blogs/facebook-setimmediate-mouse-batching) | Né mức kẹp 4ms, gom delta chuột theo frame |
| 79 | [Phát hiện tab crash](/blogs/facebook-crash-heartbeat-proxy-check) | Heartbeat localStorage, chỉ một tab báo mỗi crash |
| 80 | [Cookie DPR, che khoá trong log](/blogs/facebook-dpr-cookie-secret-redaction) | Ảnh @2x từ lượt tải sau, regex khoá SDES đúng |
| 81 | [Flux waitFor, proxy có đệm](/blogs/facebook-flux-dispatch-buffered-proxy) | Thứ tự store, lỗi vòng kèm chuỗi, gọi trước khi tải |
| 82 | [Crop và xoay sticker](/blogs/facebook-image-crop-rotation-geometry) | Crop giữa theo tỉ lệ, góc sticker trong vùng an toàn |
| 83 | [Lease subdomain giữa các tab](/blogs/facebook-tab-subdomain-lease-longpoll) | Né giới hạn 6 kết nối mỗi host, long-poll theo bảng trạng thái |
| 84 | [MQTT QoS1 gửi lại](/blogs/facebook-mqtt-qos1-republish) | Giữ publish chờ ack, gửi lại khi kết nối lại |
| 85 | [Cache Promise](/blogs/facebook-promise-cache-preload-race) | Gộp request trùng, cache lỗi ngắn, đua dữ liệu nhúng sẵn |
| 86 | [Lịch retry](/blogs/facebook-retry-backoff-schedules) | Backoff có trần, Fibonacci, báo lỗi CDN mỗi N ngày |
| 87 | [Giữ tham chiếu nhánh không đổi](/blogs/facebook-relay-recycle-nodes) | Component con khỏi render lại khi dữ liệu y nguyên |
| 88 | [Store optimistic](/blogs/facebook-relay-optimistic-store) | Copy-on-write, rollback rồi áp lại update còn sống |
| 89 | [Chỉ mục subscription](/blogs/facebook-relay-subscription-index) | Chỉ báo cho subscriber dính record bị đổi |
| 90 | [Phân trang connection](/blogs/facebook-relay-connection-pagination) | Cursor phải khớp đầu danh sách, edge không trùng |
| 91 | [Profiler kiểu middleware](/blogs/facebook-profiler-middleware-memo-check) | Bọc hàm theo chuỗi, kiểm selector có thật sự thuần |
| 92 | [Đọc EBML/WebM](/blogs/facebook-webm-ebml-cues) | Tìm byte range segment từ Cues, số nguyên variable-length |
| 93 | [Stream Range tạm dừng được](/blogs/facebook-pausable-range-stream) | Ghép segment liền kề, tải tiếp đúng byte |
| 94 | [Khoảng thời gian gắn nhãn](/blogs/facebook-tagged-time-ranges-gaps) | Ghi đè khoảng, nhảy qua lỗ buffer |
| 95 | [SourceBuffer và đồng bộ video](/blogs/facebook-sourcebuffer-video-sync) | Gom chunk trước khi append, chỉnh playbackRate cho khớp |
| 96 | [Gom tin nhắn thành cụm](/blogs/facebook-message-grouping) | Cụm 5 phút, vạch ngày, avatar đã xem |
| 97 | [Chính sách tab chat](/blogs/facebook-chat-tab-policy) | Số tab theo chiều rộng, chuỗi luật mở tab |
| 98 | [Phím tắt Markdown](/blogs/facebook-markdown-shortcuts-editor) | Gõ `- ` thành list, Backspace để hoàn tác |
| 99 | [Offset code point](/blogs/facebook-codepoint-offset-bugs) | Bốn bug cùng gốc UTF-16 và cách tránh |
| 100 | [Typeahead không nhảy](/blogs/facebook-typeahead-stable-results) | Cache tiền tố, chặn reflow, khoá hover khi cuộn phím |
| 101 | [Hit-test trên canvas](/blogs/facebook-canvas-hit-regions) | Phát lại path để biết chuột trúng hình nào |
| 102 | [Vòng tròn theo mét](/blogs/facebook-mercator-meter-circles) | Đổi bán kính mét sang ellipse pixel Mercator |
| 103 | [Dò tính năng trình duyệt](/blogs/facebook-feature-probe-tricks) | Ảnh EXIF 2×1, getter bẫy, đo scrollbar |
| 104 | [Bug locale và validate](/blogs/facebook-locale-validation-bugs) | Số theo locale, regex, thứ tự toán tử |
| 105 | [Dispose cho đúng](/blogs/facebook-dispose-leak-bugs) | Huỷ idle callback, splice(-1), xoá đúng key |
| 106 | [Hướng chữ cho từng đoạn](/blogs/facebook-bidi-paragraph-direction) | Ký tự mạnh đầu tiên, đoạn trung tính thừa hướng đoạn trước |
| 107 | [Nén log trước khi gửi](/blogs/facebook-snappy-log-compression) | Snappy bằng JS, `CompressionStream`, trace thời gian delta |
| 108 | [Nhiều video, một tiếng](/blogs/facebook-audio-manager-one-sound) | Tắt tiếng có lý do, chỉ trả lại tiếng mình đã tắt |
| 109 | [requestIdleCallback tự viết](/blogs/facebook-request-idle-callback-polyfill) | Chạy sau khi vẽ, ngân sách theo tần số màn hình |
| 110 | [Sticker động](/blogs/facebook-sticker-sprite-animation) | Sprite sheet, chống lem viền khi phóng to, phát hiện WebP động |
| 111 | [Hot Like](/blogs/facebook-hot-like-hold) | Giữ để to dần qua ba nấc, rung theo thời gian giữ, một lối ra duy nhất |
| 112 | [Bảng chọn sticker](/blogs/facebook-sticker-picker) | Nhớ tab cuối, danh sách gần đây, bắt lỗi trong từng ô |
| 113 | [Video nào được tự phát](/blogs/facebook-video-autoplay-rules) | Chuỗi luật ALLOW/PAUSE/IGNORE, phép so sánh có vùng hoà |
| 114 | [Chuẩn hoá cuộn chuột](/blogs/facebook-normalize-wheel) | wheel, mousewheel, DOMMouseScroll, lỗi dấu, gom theo khung hình |
| 115 | [@keyframes sinh lúc chạy](/blogs/facebook-runtime-keyframes) | insertRule, ghi nhớ theo thân luật, chạy lại bằng reflow |
| 116 | [Mention không cần @](/blogs/facebook-mention-strategies) | Chuỗi chiến lược regex, tên viết hoa chỉ tìm bạn bè, lỗi với chữ Đ |
| 117 | ["5 phút trước" cho cả trang](/blogs/facebook-relative-timestamp) | Một interval chung, gom tick, giờ server thay giờ máy |
| 118 | [LRU có hạn dùng](/blogs/facebook-expiring-lru-cache) | Map làm danh sách LRU, hết hạn bằng cờ đã đọc |
| 119 | [Định dạng tin nhắn Messenger](/blogs/facebook-messenger-formatting) | Regex có biên, cây range, bong bóng code lệch vì emoji |
| 120 | [Khoá giữa các tab bằng localStorage](/blogs/facebook-storage-mutex) | Ghi, setTimeout(0), đọc lại; khi nào cả hai tab cùng thắng |
| 121 | [Màu da và giới tính emoji](/blogs/facebook-emoji-skin-tone) | Chỉ nhìn phần tử cuối, thứ tự bấm quyết định kết quả |
| 122 | ["Đang nhập..." trong chat](/blogs/facebook-typing-indicator) | Bộ hẹn giờ lười thay cho reset mỗi phím, chờ một giây mới báo |
| 123 | [Hàng đợi lưu khi tab ẩn](/blogs/facebook-persisted-queue) | RAM khi chạy, localStorage khi ẩn, khoá giữa tab khi khôi phục |
| 124 | [Rút gọn số "1,2K"](/blogs/facebook-compact-number) | Làm tròn bằng số nguyên, kiểm tra tràn sang bậc kế tiếp |
| 125 | [Chặn bão log](/blogs/facebook-log-suppressor) | Tốc độ trung bình theo khoá, một dòng cảnh báo, vòng quét thả khoá |
| 126 | [Sắp xếp tự nhiên](/blogs/facebook-natural-sort) | Cắt đoạn số và chữ, so dãy số không qua Number, Intl.Collator numeric |
| 127 | [Đoán markdown](/blogs/facebook-markdown-detect) | Chuỗi regex rẻ dừng sớm, luật nào khớp nhầm với văn bản thường |
| 128 | [Ảnh thu nhỏ video](/blogs/facebook-video-thumbnails) | Tua, vẽ canvas, chọn khung có JPEG dài nhất, cover bằng cách đổi dấu, lỗi canvas dùng chung |
| 129 | [Phát hiện video kẹt](/blogs/facebook-buffering-detector) | Ba trạng thái, ngưỡng 0,1 giây để vào và 1 giây để thoát, giấu sự kiện playing |
| 130 | [Hàng đợi tải video](/blogs/facebook-download-priority-queue) | Một suất tải cho cả trang, xô ưu tiên làm tròn, chen ngang, ưu tiên bằng tổng điểm |
| 131 | [Đồng hồ dùng chung](/blogs/facebook-shared-stopwatch) | Đếm tham chiếu theo mã nội dung, đếm phần hợp, chỉ người cuối ghi log |
| 132 | [Chỉ mục typeahead](/blogs/facebook-local-typeahead-index) | Chỉ mục ngược, giao bằng bộ đếm, cache kết quả server theo tiền tố dài nhất |
| 133 | [Gộp lời gọi và thử lại](/blogs/facebook-promise-rate-limit-retry) | rateLimit dùng chung promise, backoff nhân √2, thử lại dừng khi query cũ |
| 134 | [Phím tắt theo lớp](/blogs/facebook-keyboard-shortcut-layers) | Lớp phím cho modal, bộ lọc ô nhập liệu, phím giữ qua chuyển trang |
| 135 | [Regex hashtag Unicode](/blogs/facebook-hashtag-unicode-regex) | `\p{L}\p{M}`, ZWNJ, lookbehind bỏ qua dấu, lỗi `fromCharCode` ngoài BMP |
| 136 | [Sự kiện giữa các tab](/blogs/facebook-cross-tab-events) | Sự kiện `storage`, gói tin có thời điểm, mất lần emit trùng mili giây |
| 137 | [Ghép danh sách và thời lượng](/blogs/facebook-list-duration-format) | Gập bằng mẫu dịch, chèn phần tử React, giây lẻ trong `formatShort` |
| 138 | [Sao chép và Ctrl+K](/blogs/facebook-clipboard-kill-ring) | Textarea tạm, nhánh iOS, lùi khi `writeText` lỗi, clipboard phụ |
| 139 | [Bốn cái pool nhỏ](/blogs/facebook-object-canvas-pools) | Object pool, rAF không ngủ, pool canvas, cache kích thước ảnh |
| 140 | [Chế độ tương phản cao](/blogs/facebook-high-contrast-detect) | Viền hai màu, sprite bằng `content: url()`, `forced-colors`, chỉ đo một lần |
| 141 | [Theo dõi kích thước bằng iframe](/blogs/facebook-element-resize-iframe) | Window của iframe nhận resize, gộp theo khung hình, điều kiện dọn dẹp luôn sai |
| 142 | [Textarea tự giãn](/blogs/facebook-textarea-autosize-mirror) | Ô gương, ba dấu chấm, sáu thuộc tính là chưa đủ, `field-sizing` |
| 143 | [Khung vùng chọn](/blogs/facebook-selection-rect-toolbar) | Bỏ hình rộng 0, khung toàn số 0, đo đầu dòng, đặt thanh công cụ |
| 144 | [Tiến trình giả và dung lượng](/blogs/facebook-fake-progress-file-size) | Hàm mũ có trần 98%, trộn với bước thật, `formatFileSize` ném lỗi dưới 1 byte |
| 145 | [Xoá chữ theo grapheme](/blogs/facebook-editor-word-commands) | Backspace theo surrogate, regex xoá từ, Ctrl+T chẻ đôi emoji |
| 146 | [Thứ tự Tab cho popover](/blogs/facebook-popover-inline-tab-order) | Tắt Tab trong layer, aria-owns, tự chuyển focus ở các mép |
| 147 | [Đăng ký Web Push](/blogs/facebook-web-push-registration) | Đồng bộ khi tải trang, chặn đăng ký trùng, hỏi tab qua MessageChannel |
| 148 | [License DRM qua EME](/blogs/facebook-eme-drm-license) | Cấu hình key system, hai kiểu request và phản hồi, vòng ClearKey |
| 149 | [Dán HTML vào editor](/blogs/facebook-draft-paste-html) | Parse trong document trơ, thẻ và style thành khối và kiểu chữ |
| 150 | [Một video, nhiều chỗ](/blogs/facebook-portable-video-places) | Sổ đăng ký chỗ, portal vào div tách rời, giữ chỗ 10 giây |
| 151 | [Cache tải trước video](/blogs/facebook-video-prefetch-cache) | Khoá bỏ chữ ký, dùng một lần, hết hạn 5 giây, gộp đoạn |
| 152 | [IntersectionObserver dự phòng](/blogs/facebook-intersection-observer-fallback) | Nghe scroll ở pha capture, MutationObserver, cắt qua khung overflow |
| 153 | [Đường dẫn hướng video 360](/blogs/facebook-360-video-guide-path) | Đứng yên rồi ease-in-out 2 giây, đường ngắn quanh vòng, quay về êm |
| 154 | [Nhiều luồng trên một kết nối MQTT](/blogs/facebook-request-streams-mqtt) | Hàng đợi khi mất mạng, lô chia đôi, xác nhận hai mã lỗi, tự thử lại |
| 155 | [Đọc URL an toàn](/blogs/facebook-safe-uri-parsing) | Regex RFC 3986, danh sách scheme, ký tự giống "/", chặn open redirect |
| 156 | [Ba kiểu thay đổi của thực thể](/blogs/facebook-draft-entity-mutability) | MUTABLE, IMMUTABLE, SEGMENTED, gỡ ở mép, chữ gõ vào mang thực thể nào |
| 157 | [localStorage cho chắc](/blogs/facebook-safe-web-storage) | Chờ đồng ý cookie, ghi thử, log ai chiếm chỗ, máy chủ quyết định dọn |
| 158 | [Cache cho bảng cuộn dài](/blogs/facebook-paged-list-cache) | Dữ liệu theo id, danh sách theo query, trạng thái theo dòng, xin trước một trang |
| 159 | [Toán của carousel](/blogs/facebook-carousel-offset-math) | Một công thức cho căn giữa và căn đầu cuối, đo kể cả margin, chữ phải sang trái |
| 160 | [Menu nhảy tới vùng](/blogs/facebook-landmark-nav-menu) | Quét landmark, tính tên theo ARIA, roving tabindex, gõ chữ để nhảy |
| 161 | [Áp lực ngược phía ghi](/blogs/facebook-writable-stream-backpressure) | highWaterMark, desiredSize, ready, một lần ghi mỗi lúc, close xếp hàng |
| 162 | [Handle đăng ký trả ngay](/blogs/facebook-deferred-subscription-handle) | Chọn đường truyền theo chủ đề, tải client lười, chặn tin sau khi huỷ |
| 163 | [Bài đăng lạc quan](/blogs/facebook-optimistic-post-preview) | Bốn kiểu chờ, xem trước bằng object URL, payload đủ trường, thu hồi URL |
| 164 | [Âm báo một lần cho nhiều tab](/blogs/facebook-sound-tab-dedupe) | Khoá theo giây trong localStorage, năm khoá gần nhất, chỗ đua đọc ghi, cache Audio |
| 165 | [Timer theo trang](/blogs/facebook-soft-nav-page-timers) | Sổ timer, huỷ khi chuyển mềm, timer sống qua chuyển trang, đo thời gian bỏ phí khi lệch phiên bản |
| 166 | [Đo thao tác theo kịch bản](/blogs/facebook-perf-scenario-triggers) | Trigger thành công, bỏ dở, lỗi, hết giờ, lấy mẫu lúc bắt đầu, chặn cùng tick |
| 167 | [Tự đo tỉ lệ mất log](/blogs/facebook-funnel-loss-audit) | Bốn bộ đếm trong localStorage, công thức mất, số thứ tự theo phiên, lệch khi nhiều tab |
| 168 | [Tải bảng theo từng ô](/blogs/facebook-field-granular-loader) | Cache theo ô, request hàng × cột, lô theo số cột, bộ đếm phản hồi, object ổn định |
| 169 | [Hàng đợi tải ảnh](/blogs/facebook-photo-upload-queue) | Giới hạn song song, thu nhỏ JPEG giữ danh tính file, thử lại lên đầu, huỷ mà ảnh vẫn lên |
| 170 | [Một bộ lắng nghe cho cả trang](/blogs/facebook-primer-event-delegation) | `rel`/`ajaxify`, tải handler khi cần, khoá logic, hover chờ đứng yên, phát lại click trước hydrate |
| 171 | [Đo độ trễ sự kiện](/blogs/facebook-event-latency-profiler) | Chờ luồng chính, cộng thời gian handler, rAF rồi rAF hoặc timeout, lấy mẫu 1/w |
| 172 | [Dựng URL có kiểu](/blogs/facebook-typed-route-builder) | Mẫu `{?tab}`, kiểu int/bool/enum/exists/mảng, đoạn tuỳ chọn rơi xuống query |
| 173 | [Gắn token chống CSRF](/blogs/facebook-csrf-token-attach) | Token đọc và ghi khác nhau, miền con, loại CDN và miền nhái, chặn `../` |
| 174 | [Ngữ cảnh log theo DOM](/blogs/facebook-dom-log-context) | `data-ft` gần nhất thắng, nối khoá từ gần tới xa, nhảy qua `data-ownerid`, chặn vòng lặp |
| 175 | [Định dạng ngày theo khoảng](/blogs/facebook-period-date-format) | Bảng today/thisWeek/thisYear, khoảng đầu tiên khớp, ký hiệu kiểu PHP, nhầm mili giây |
| 176 | [Sổ ghi thanh cố định khi cuộn](/blogs/facebook-viewport-bounds-scroll) | Lớn nhất mỗi cạnh, gỡ thanh theo trang, giữ trong tầm nhìn với đệm 10px, đo thanh cuộn |
| 177 | [Ghép Resource Timing với request](/blogs/facebook-resource-timing-match) | Sổ request có giới hạn, ghép theo URL và khoảng bao, mỗi bản ghi một lần, cache hay không rõ |
| 178 | [Cài đặt hai bản có xác nhận](/blogs/facebook-confirmed-shadow-settings) | Hàng đợi một chỗ, lỗi thì quay về và bỏ hàng, bỏ tiếng vọng theo id cửa sổ |
| 179 | [TimeSlice cho callback bất đồng bộ](/blogs/facebook-timeslice-async-context) | Bọc lúc đăng ký, id gốc của chuỗi, cờ tiếp nối, buffer vòng, observer theo thứ tự |
| 180 | [Cắt danh sách cho vừa thanh bên](/blogs/facebook-fit-lists-to-height) | Đo phần cố định, chia đôi có kẹp 1 tới 5, phần dư chảy sang, hết chỗ thì tự cuộn |
| 181 | [Số liệu phiên tìm kiếm](/blogs/facebook-search-session-metrics) | Query chưa xoá lùi, lịch sử theo ký tự, độ trễ query cuối, id request theo tiền tố, che query |
| 182 | [Marker JPEG và ảnh 360](/blogs/facebook-jpeg-markers-photosphere) | Đọc kích thước, EXIF, XMP theo marker, dừng ở SOS, đoán ảnh 360 theo GPano rồi theo hình dạng |
| 183 | [Store quay lui và phát lại](/blogs/facebook-store-revert-replay) | Lịch sử từng action, chạy store theo thứ tự phụ thuộc, xếp hàng khi xem lại, phát lại hoặc chốt |
| 184 | [Ghi chú đo lường có kiểu](/blogs/facebook-typed-annotations-null-object) | Bốn loại ghi chú với cách gộp riêng, bản rỗng cho phiên không lấy mẫu, Map tạo khi cần |
| 185 | [Trạng thái giao diện trong URL](/blogs/facebook-view-state-url-roundtrip) | Chuẩn hoá trạng thái rồi ghi, đọc ngược ra đúng bản chuẩn hoá, từ chối URL lạ |
| 186 | [Năm, tháng, ngày giữa hai ngày](/blogs/facebook-calendar-period-diff) | Cộng tháng kẹp cuối tháng, đếm tháng bằng ước lượng rồi lùi, tách tham lam theo đơn vị |
| 187 | [Chấm xanh tự tắt đúng lúc](/blogs/facebook-presence-expiry-timers) | Lần hoạt động cuối chỉ tiến lên, một hẹn giờ cho mỗi người online, quyền riêng tư lúc đọc |
| 188 | [Chuỗi hoạt ảnh không bị trôi](/blogs/facebook-animation-chain-lateness) | Trừ độ trễ khung hình lúc bắt đầu, hẹn giờ kết thúc, checkpoint, nhường quyền khi người dùng cuộn |
| 189 | [Đại số của hàm easing](/blogs/facebook-easing-function-algebra) | Phản chiếu, ghép vào ra, ghim hai đầu, back, elastic, bounce, xuất `linear()` của CSS |
| 190 | [Đổi :) thành emoji đúng lúc](/blogs/facebook-emoticon-boundary-replace) | Mẫu dài trước, lookaround thay cho regex ăn khoảng trắng, chờ con trỏ đi qua |
| 191 | [Thanh tua video kéo được](/blogs/facebook-video-scrubber-drag) | Reducer trả object cũ, giữ tỉ lệ kéo tới khi currentTime đổi, cache hình chữ nhật, phím tua |
| 192 | [Khoảng ngày có preset và so sánh](/blogs/facebook-date-range-presets-compare) | Khoảng nửa mở, kỳ trước cùng độ dài, tháng trước không rỗng ở cuối tháng, hôm nay theo múi giờ |
| 193 | [Chạy hàm khi đủ nhiều sự kiện](/blogs/facebook-callback-dependency-arbiter) | Bộ đếm phụ thuộc, điều kiện bền và thoáng qua, ba kiểu giữ sự kiện, listener trả false |
| 194 | [Gói đường dẫn nút theo dõi vào một chuỗi](/blogs/facebook-tracking-node-path-encoding) | Một hai ký tự ASCII mỗi nút, bốn lớp ký tự không chồng nhau, bỏ cả chuỗi khi hỏng, gắn vào JSON |
| 195 | [Máy trạng thái đo độ trễ realtime](/blogs/facebook-realtime-beacon-state-machine) | Bảng chuyển trạng thái, hai vòng gửi nhận, hẹn giờ chờ tin, ghi sự kiện tới muộn |
| 196 | [Vùng chọn ngược trong Draft.js](/blogs/facebook-draft-directional-selection) | Lá focus đặt điểm tạm, lá anchor extend về, biên tính cả hai đầu, đường lùi khi không có extend |
| 197 | [Giải mã ảnh mã hoá trong trình duyệt](/blogs/facebook-encrypted-image-decrypt) | Gỡ khoá khỏi URL trước khi tải, AES-GCM qua Web Crypto, IV ở đầu tệp, phát hiện sửa dữ liệu |
| 198 | [Hàng đợi nhấp nháy tiêu đề tab](/blogs/facebook-title-blink-queue) | Hai lớp tiêu đề, hàng đợi thông điệp, số tin đã đọc dùng chung giữa các tab |
| 199 | [Cây lá của khối chữ Draft.js](/blogs/facebook-draft-block-tree-leaves) | Metadata dùng chung, so sánh bằng ===, decorator ghép, cây hai tầng đoạn và lá |
| 200 | [Gõ bằng bộ gõ trong Draft.js](/blogs/facebook-draft-ime-composition) | MutationObserver, offset key của lá, chờ 20 ms sau compositionend, vẽ lại một lần |
| 201 | [Vùng chọn thành hai con số](/blogs/facebook-selection-text-offsets) | Duyệt cây không đệ quy, offset trên phần tử, extend cho vùng chọn ngược |
| 202 | [Kho theo khoá và bộ tải gom id](/blogs/facebook-keyed-callback-manager) | Ô 0 nghĩa là đã chạy, duyệt hai pha, gom khoá thiếu vào một yêu cầu |
| 203 | [Gửi tín hiệu bằng ảnh và iframe trống](/blogs/facebook-async-signal-nonblocking-iframe) | Chờ load, chỉ host của mình, báo đúng một lần, Image của iframe trống |
| 204 | [Giấu địa chỉ link trong thanh chat](/blogs/facebook-quiet-links-status-bar) | Cất href khi rê chuột, trả lại khi Ctrl + click hay chuột giữa |
| 205 | [Bộ lọc URI đổi tên miền](/blogs/facebook-uri-filter-hostname-rewrite) | Lọc lúc ra chuỗi, thứ tự chat, https, đổi đuôi, CDN sang .onion |
| 206 | [Chia bề rộng dock chat](/blogs/facebook-dock-tabs-width-split) | Trừ lề và nút, chuỗi luật chia, nút chỉ lớn lên, chờ thoát toàn màn hình |
| 207 | [Đổi khoá cả cây khối Draft.js](/blogs/facebook-draft-rekey-block-tree) | Đọc liên kết từ bản gốc, ghi vào bản sửa, khoá không giống số |
| 208 | [Đếm tương tác người dùng với video](/blogs/facebook-video-interaction-counter) | Set theo tên, hook báo bắt đầu/kết thúc, StrictMode, ẩn thanh điều khiển |
| 209 | [Chẩn đoán kết nối MQTT](/blogs/facebook-mqtt-connect-diagnosis) | Hẹn giờ sau khi kết nối, bộ đếm có tên theo nguyên nhân |
| 210 | [Giữ chỗ đọc khi DOM đổi phía trên](/blogs/facebook-scroll-aware-dom) | Đo trước và sau, bù phần chênh, bỏ qua phần tử đang thấy |
| 211 | [Khung xem ảnh vừa màn hình](/blogs/facebook-photo-viewer-best-fit) | Khung theo tỉ lệ, không phóng ảnh nhỏ, chọn bản theo DPR, "hoặc" và "và" |
| 212 | [Túi gom các đăng ký để huỷ một lần](/blogs/facebook-subscriptions-handler-bag) | Năm kiểu hàm huỷ, thêm sau khi đóng thì huỷ ngay, gom lỗi khi huỷ |
| 213 | [Câu tìm kiếm có cấu trúc của Facebar](/blogs/facebook-facebar-structured-query) | Mảnh chữ và thực thể, kiểu phân tầng, trim, khoá cache trùng |
| 214 | [Lịch chạy quảng cáo theo giờ trong tuần](/blogs/facebook-ads-daypart-schedule) | Gộp khoảng trong ngày, gom ngày giống nhau, gom không tối đa |
| 215 | [Giờ trong ngày vòng qua nửa đêm](/blogs/facebook-time-of-day-wraparound) | Cộng qua Date UTC hay modulo, fromSecondOfDay ra 25 giờ, khoảng qua đêm |
| 216 | [Danh sách bạn xếp hạng sẵn](/blogs/facebook-ranked-buddy-list) | Thứ hạng kèm trạng thái lúc xếp, xuống cuối khi đổi, ô tìm kiếm xen kẽ |
| 217 | [Con trỏ lật ảnh trên cửa sổ album](/blogs/facebook-photo-viewer-cursor) | Lố một ô, nhìn trước 4 ảnh, xin thêm từ con trỏ ở mép, xin trùng |
| 218 | [Một request, nhiều phản hồi](/blogs/facebook-multi-response-transport) | Tách luồng fetch theo dấu phân cách, is_first/is_last, iframe làm đường lui |
| 219 | [Giới hạn góc nhìn ảnh 360 không trọn vòng](/blogs/facebook-partial-panorama-limits) | Kẹp yaw và pitch theo phần ảnh có thật, chỗ bản gốc tính lệch |
| 220 | [Ghi nhiều style qua cssText](/blogs/facebook-style-apply-shorthand) | Gộp thành một lần ghi, đổi tên thuộc tính, số 0 bị bỏ |
| 221 | [Cầu postMessage có bản giả chạy sớm](/blogs/facebook-xd-arbiter-buffer-handshake) | Gom tin nhắn trước khi bản thật tải, kiểm tra origin, chuyển giao hàng đợi |
| 222 | [Module tải lười giữ mức ưu tiên](/blogs/facebook-deferred-module-priority) | Một tham chiếu cho mỗi id, huỷ lắng nghe không huỷ tải, preload rỗng |
| 223 | [Cây đoạn thời gian từ Resource Timing](/blogs/facebook-resource-timing-segment-tree) | Dựng cây từ mốc, quy tắc gần nhất hay trước đó, cấu hình dùng chung bị sửa |
| 224 | [Giờ địa phương rơi vào khoảng hụt hay chồng của DST](/blogs/facebook-dst-wall-clock-gap-overlap) | Chỗ hở kẹp về lúc đổi, chỗ chồng chọn lần nào, so với Temporal |
| 225 | [Xoá vùng chọn trong cây khối của Draft.js](/blogs/facebook-draft-tree-remove-range) | Nối lại anh em và cha con, khối cuối có con bị bỏ rơi |
| 226 | [Cửa sổ tua lại của video trực tiếp](/blogs/facebook-live-rewind-window) | Vùng seekable, cờ đang xem lại, kẹp về mép trực tiếp |
| 227 | [Kiểm tra phần tử hiện ra khi cuộn](/blogs/facebook-on-visible-scroll-check) | Một bộ lắng nghe cho nhiều mốc, cờ lần đo đầu, gắn lại sau reset |
| 228 | [Một lần dán đi đường nào](/blogs/facebook-draft-paste-decision) | File, clipboard nội bộ, HTML hay chữ thường, isImage và indexOf |
| 229 | [Bộ đếm thời gian tự thân](/blogs/facebook-profiling-self-time-counters) | Ngăn xếp tự tạm dừng cha, dừng cha khi con còn mở, nhãn đi theo callback |
| 230 | [Menu chọn thoát khỏi khung cuộn](/blogs/facebook-selector-escape-scroll-layer) | Nhấc menu ra khỏi khung cuộn, select ẩn đồng bộ, tự gửi form khi đóng |
| 231 | [Đường đi điều hướng và điểm bấm](/blogs/facebook-script-path-navigation-log) | Ngăn xếp lớp phủ, lưu qua lần tải bằng sessionStorage, log nguồn và đích |
| 232 | [Chia chiều rộng cột bảng theo flexGrow](/blogs/facebook-fixed-table-flex-columns) | Nồi còn lại cho tổng đúng từng pixel, nhóm cột, phần dư bị mất |
| 233 | [Popup tự đổi kích thước theo nội dung](/blogs/facebook-popup-window-auto-size) | Mở giữa cửa sổ cha, resizeBy theo nội dung, vì sao không bao giờ hẹp lại |
| 234 | [Dirty bit cho từng hàng danh sách](/blogs/facebook-list-row-dirty-bits) | Nguồn dữ liệu bất biến biết hàng nào đổi, bẫy key theo vị trí |
| 235 | [Thử lại trang API và chia đôi limit](/blogs/facebook-graph-api-shrinking-page-retry) | Lỗi thì xin ít dòng hơn, đếm lượt đúng nghĩa, không sửa tham số người gọi |
| 236 | [Đồng hồ "x phút trước" hẹn đúng lần đổi chữ](/blogs/facebook-live-timer-next-change) | Mỗi nhãn báo lần đổi kế tiếp, timer dùng chung, sàn 60 giây |
| 237 | [Cổng quyết định có báo tin nhắn hay không](/blogs/facebook-message-notification-gate) | Thứ tự điều kiện chặn, desktop hay âm báo, giới hạn mỗi cuộc trò chuyện |
| 238 | [Chuỗi nguồn dự phòng cho request Relay](/blogs/facebook-relay-network-fallback-chain) | Tải trước, cache rồi mạng, ifEmpty, mutation xoá cache |
| 239 | [Chính sách thử lại của Graph API](/blogs/facebook-graph-api-retry-policy) | Lỗi hồi phục được, số lượt theo phương thức, xref mới mỗi lần |
| 240 | [Trang bình luận có cờ ẩn hiện](/blogs/facebook-comment-list-page-states) | Lật trang ẩn thay vì gọi server, số đếm hai phía, trang bình luận mới |
| 241 | [Id cuộc trò chuyện có kiểu và bảng nối id](/blogs/facebook-typed-thread-id-map) | Id tạm cho nhóm mới, khoá cặp không cần BigInt, đổi id ở cửa vào |
| 242 | [Số đỏ trên biểu tượng thông báo và lịch sử số đếm](/blogs/facebook-jewel-badge-count-history) | Số người dùng đã thấy lúc bấm, mốc bấm đầu tiên, đồng bộ đã xem giữa các tab |
| 243 | [So hai ảnh chụp danh sách bình luận](/blogs/facebook-connection-snapshot-diff) | Suy ra bình luận mới, bị xoá, ẩn hiện và id tạm thành id thật |
| 244 | [Tìm trong cuộc trò chuyện, ngữ cảnh có tin lính canh](/blogs/facebook-in-thread-search-results) | Kẹp chỉ số kết quả, xin dư một tin để biết còn nữa, không thay bằng mảng ngắn hơn |
| 245 | [Cửa sổ cuộc gọi bắt tay bằng hai nonce](/blogs/facebook-call-popup-nonce-handshake) | Kiểm origin và nonce, đổi nonce sau bắt tay, hàng chờ tín hiệu theo khoá |
| 246 | [Bộ chọn ngày điền dần và phép kẹp theo tầng](/blogs/facebook-partial-date-picker-clamp) | Kẹp năm, tháng, ngày theo tầng, mốc trên của ngày điền dở |
| 247 | [Dàn phẳng interaction trace cho profiler](/blogs/facebook-interaction-trace-flatten) | Chọn trace theo phiên ghi, đổi số đo thành khối, xuất Trace Event |
| 248 | [Log luồng đăng bài có video](/blogs/facebook-video-post-flow-funnel) | Cờ chỉ bật có thứ tự ưu tiên, logger rỗng, mỗi sự kiện một lần |
| 249 | [Tóm tắt cuộc gọi qua lần tải lại](/blogs/facebook-call-summary-persist) | Hai đồng hồ, JSON có phiên bản, so trước ghi sau, bản mồ côi |
| 250 | [Timeout theo tốc độ khi gửi từng phần](/blogs/facebook-upload-chunk-adaptive-timeout) | Đo khi nhận đủ, timeout có sàn, chia đôi khi chậm |
| 251 | [Đọc URL theo bảng kiểu của route](/blogs/facebook-typed-route-parse) | Khớp mẫu, ngữ pháp kiểu đệ quy, get và getOptional |
| 252 | [Cổng chuyển dần sang endpoint mới](/blogs/facebook-endpoint-migration-gate) | Quyết định theo tham số, danh sách chặn hay cho phép, đếm lý do |
| 253 | [Tìm emoji theo từ đồng nghĩa](/blogs/facebook-emoji-synonym-search) | Hậu tố chống đụng prototype, xếp ba tầng, nạp vừa đủ |
| 254 | [Tua lại trạng thái debug của video](/blogs/facebook-debug-history-time-travel) | Mỗi thuộc tính một cách ghi, ảnh chụp cuối, tua lùi và tiến |
| 255 | [Lọc lỗi theo cửa sổ và gắn trọng số](/blogs/facebook-error-sampling-weight) | Cửa sổ trượt theo dấu vân tay, trọng số bù phần bỏ, dọn dấu cũ |
| 256 | [Video dự phòng khi tab không hoạt động](/blogs/facebook-video-fallback-inactive-tab) | Hẹn giờ tải, hoãn khi tab ẩn, cờ chờ khi quay lại |
| 257 | [Chọn số vạch trục cho nhãn không trùng](/blogs/facebook-tick-label-collision) | Giảm số vạch tới khi nhãn khác nhau, nới miền theo độ lớn |
| 258 | [LRU xoá trong O(1) bằng số thế hệ](/blogs/facebook-lru-generation-clear) | Hai nút canh, khoá từ đối số, gỡ lười nút hết hạn |
| 259 | [Cắt chữ nhiều nút bằng tìm nhị phân](/blogs/facebook-binary-search-ellipsis) | Đo chiều cao thật, tìm theo từ rồi ký tự, lùi từ nút cuối |
| 260 | [Hồi sinh dấu đánh dấu trong payload server](/blogs/facebook-transport-marker-revive) | Hồi sinh từ lá lên gốc, module lười, đếm lần ghi một lần |
| 261 | [Chờ phần tử được gắn vào DOM](/blogs/facebook-on-attached-to-dom) | Một MutationObserver chung, tự tắt, lỗi xoá khi đang duyệt |
| 262 | [Kiểm tra bất biến cây khối Draft.js](/blogs/facebook-tree-block-invariants) | Bất biến từng khối, đi từ khối đầu, tập đã thăm chống vòng |
| 263 | [Đếm khung rớt của animation](/blogs/facebook-animation-frame-drop-log) | Bốn ngăn 1, 2, 4, 8, trừ thời gian dừng, log lượt 1, 2, 4, 8 |
| 264 | [Gộp sâu với chiến lược mảng](/blogs/facebook-merge-deep-strategies) | Bắt chọn cách gộp mảng, giới hạn độ sâu, bẫy khoá __proto__ |
| 265 | [Dispatcher đăng ký store tường minh](/blogs/facebook-explicit-store-registration) | Cờ theo token, chế độ strict, bẫy waitFor store chưa đăng ký |
| 266 | [Pool canvas WebGL có giới hạn](/blogs/facebook-webgl-canvas-pool) | Giới hạn theo nhóm, giao lại canvas cũ nhất, FIFO, khoá nối chuỗi |
| 267 | [Theo dõi nơi còn gọi code cũ](/blogs/facebook-code-use-monitor) | Chuỗi owner từ fiber, chỉ giữ hình dạng object, lấy mẫu |
| 268 | [Lệnh DOM gửi kèm response](/blogs/facebook-async-dom-commands) | Tìm phần tử quanh relativeTo, lệnh eval, một lỗi dừng cả loạt |
| 269 | [Bảng route sắp theo độ cụ thể](/blogs/facebook-route-specificity-sort) | So từng đoạn regex, chữ trước số trước chữ, lỗi dấu chấm |
| 270 | [Thay token không lặp dấu câu](/blogs/facebook-fbt-token-punctuation) | Khớp token cùng dấu câu, phần tử qua \u0017, luật biến âm |
| 271 | [Khoá cache từ props](/blogs/facebook-props-stringifier-key) | Mảng theo nội dung, object theo danh tính, case NaN không khớp |
| 272 | [Hai hàm so sâu](/blogs/facebook-deep-equals-vs-compare) | Mảng theo vị trí hay như tập hợp, Map và Date luôn bằng, khoá kế thừa |
| 273 | [Debounce chạy đầu](/blogs/facebook-debounce-leading-core) | Khoảng chặn tự kéo dài, hẹn giờ truyền vào, isPending dễ hiểu nhầm |
| 274 | [JSON-RPC hai chiều với iframe](/blogs/facebook-json-rpc-peer) | Một lớp cho hai đầu, callback cuối là request, hai trả lời cho một id |
| 275 | [Cắt chữ không cắt đôi range](/blogs/facebook-partition-text-ranges) | Lùi về đầu range, offset theo code point, range chồng nhau |
| 276 | [Ô nhập mốc thời gian](/blogs/facebook-clock-timestamp-input) | Kiểm từng phím, chuẩn hoá khi rời ô, dấu chấm thành một phút |
| 277 | [Hook state lưu localStorage](/blogs/facebook-stored-state-hook) | Cờ đã sửa, đổi khoá không đọc lại, xoá sạch khi đầy |
| 278 | [Trộn bình luận theo giây video](/blogs/facebook-merge-comments-video-time) | Hai con trỏ, bỏ trùng id, bình luận thiếu giây lúc mất lúc còn |
| 279 | [Video tự lặp có giới hạn](/blogs/facebook-video-loop-limit) | Đếm số lần phát, sổ tuỳ chọn giữa plugin, cờ đang lặp lệch |
| 280 | [Cập nhật chờ thread về](/blogs/facebook-delayed-thread-updates) | Giữ tin của thread chưa tải, hàng chờ chung đảo thứ tự |
| 281 | [Câu trả lời mẫu có ô điền](/blogs/facebook-saved-reply-tokens) | Ô là entity IMMUTABLE, String.replace hỏng với ký hiệu $ |
| 282 | [Đổi store thành Promise](/blogs/facebook-store-to-promise) | Đăng ký trước rồi mới đọc, huỷ và hết giờ |
| 283 | [Ghép hàm so sánh](/blogs/facebook-comparator-factories) | Hai null so ra 1, null luôn cuối, kiểm ba quy tắc của sort |
| 284 | [Kéo hay bấm theo ngưỡng](/blogs/facebook-drag-click-threshold) | Từ chối kéo thì hỏi lại mỗi lần nhích, thả ra thành click |
| 285 | [Thời lượng không dùng tháng trung bình](/blogs/facebook-duration-average-month) | 365 ngày thành 11 tháng 30 ngày, tách bằng số nguyên |
| 286 | [Xoay ảnh 360 theo cuộn](/blogs/facebook-360-scroll-parallax) | Ease theo vị trí, lỗi dấu khi thu theo mép ảnh |
| 287 | [Tên trong dòng đã thu hồi tin nhắn](/blogs/facebook-unsent-message-label) | Khung chat và danh sách chọn tên theo hai thứ tự |
| 288 | [Mốc thời gian phụ đề](/blogs/facebook-caption-timestamps) | new Date nuốt giờ, .5 đọc thành 5 ms, lỗi trả 0 |
| 289 | [Di chuyển khối trong cây Draft.js](/blogs/facebook-draft-move-block) | Bảy con trỏ, chèn trước lệch một ô trong danh sách con |
| 290 | [EventEmitter khi đang phát](/blogs/facebook-emitter-reentry) | Xoá hết vẫn chạy, phát lồng mất listener hiện tại, gỡ theo vị trí |
| 291 | [Giờ hẹn theo múi giờ của tiệm](/blogs/facebook-shop-time-label) | Ngày theo tiệm nhưng giờ theo máy, "CST" hai nghĩa |
| 292 | [Ô hạn dùng thẻ MM/YY](/blogs/facebook-card-expiry-input) | Không xoá được dấu gạch, "4/27" thành "42/7", lớp ký tự có "\|" |
| 293 | [Đọc trường JSON theo đường dẫn](/blogs/facebook-path-field-parser) | Dữ liệu hỏng thành false, filter(Boolean) bỏ số 0 |
| 294 | [So hai vùng nhắm quảng cáo](/blogs/facebook-location-spec-equal) | Ghim gom theo ô làm tròn, thiếu đơn vị, rỗng một bên là bằng |
| 295 | [Tự đọc chuỗi ISO 8601](/blogs/facebook-iso-date-parse) | Phần lẻ qua số thực, ngày sai cuộn tháng, thiếu múi thành UTC |
| 296 | [Đóng băng sâu và cập nhật sâu](/blogs/facebook-deep-freeze) | Vòng tham chiếu, mảng byte ném lỗi, Map và Date vẫn sửa được |
| 297 | [Toạ độ có hệ viewport, document](/blogs/facebook-dom-point) | Cộng ngược mất hệ, trừ lệch một lần cuộn, tên hệ gõ nhầm |
| 298 | [Placeholder vẫn hiện khi đã focus](/blogs/facebook-sticky-placeholder) | Nghe phím nên cắt, dán bằng menu, tự điền để gợi ý sai |
| 299 | [Ô chọn tệp: chọn lại cùng tệp](/blogs/facebook-file-picker-reselect) | Thay bằng clone mất trình nghe, value = '' là đủ |
| 300 | [Chặn bôi đen chữ theo vùng](/blogs/facebook-no-select-zones) | Tổ tiên gần nhất, không miễn ô soạn thảo, gỡ hai lần |
| 301 | [Khoá tỉ lệ rộng/cao và điểm ảnh thật](/blogs/facebook-aspect-lock-size) | Math.floor mất một hàng, cao 0 làm sụp chiều rộng, méo không báo |
| 302 | [Thả cả thư mục vào trang](/blogs/facebook-folder-drop-recursive) | Tệp lỗi làm Promise treo, mất đường dẫn, nhánh files ném TypeError |
| 303 | [Cảnh báo Self-XSS trong console](/blogs/facebook-self-xss-console-warning) | %c đoán theo window.chrome, regex không cắt được tiếng Nhật |
| 304 | [Chuỗi đã dịch giả làm chuỗi](/blogs/facebook-fbt-result-string) | Báo mỗi lần bị xử lý như chuỗi, nhưng thiếu length và để + lọt |
| 305 | [Che mờ cả trang trừ một phần tử](/blogs/facebook-spotlight-four-blinds) | Bốn tấm theo document, chiều rộng âm, đường kẻ ở mép lẻ |
| 306 | [Cấu hình tooltip từ data-* và kho](/blogs/facebook-tooltip-data-attrs) | delay "0" thành 1000 ms, offsetY là chuỗi, || không tắt được cờ |
| 307 | [Lịch sử ngôn ngữ trong cookie](/blogs/facebook-locale-history-cookie) | Xoá trùng chỉ khi kề nhau, slice bỏ kết quả, phình tới 4096 byte |
| 308 | [Callback đúng một lần cho request CORS](/blogs/facebook-cors-request-once) | Hai cờ chặn lặp tách rời, đổi tham số nơi gọi, so method phân biệt hoa thường |
| 309 | [Ghi nhận khi phần tử hiện trọn vẹn](/blogs/facebook-full-view-two-corners) | Hai góc trên dưới, ngưỡng thưa không bắn với phần tử cao hơn màn hình |
| 310 | [Menu mở khi rê chuột, nuốt click 250ms](/blogs/facebook-hover-menu-click-guard) | Chốt click cũng giúp cảm ứng, nhưng khe 8px đóng menu, chọn nhanh bị nuốt |
| 311 | [Đóng popover khi khung cuộn trôi đi](/blogs/facebook-layer-hide-on-scroll) | Đo popover thay vì nút mở, một khung cuộn, gọi hàm không có trong lớp |
| 312 | [Menu chọn một và chọn nhiều](/blogs/facebook-selectable-menu-modes) | Bỏ chọn được mục khoá, setValue luôn phát change, getSelection đổi kiểu |
| 313 | [Giữ con trỏ khi đổi sang soạn thảo khối](/blogs/facebook-caret-flat-to-blocks) | Quên ký tự xuống dòng, không dừng khi tìm thấy, gộp dòng trống cuối |
| 314 | [Huỷ một vùng trang kéo theo mọi vùng bên trong](/blogs/facebook-pagelet-destroy-tree) | Hỏi DOM lúc huỷ nên sót vùng đã portal, chi phí bình phương, lỗi chặn cả cây |
| 315 | [Bật tắt hành vi gắn thêm theo lớp](/blogs/facebook-behavior-subclass-id) | Id trên hàm khởi tạo bị lớp con thừa kế, hasBehavior đúng cả khi tắt |
| 316 | [Nghe nhiều store, tính lại một lần mỗi lượt](/blogs/facebook-store-coalesce-recalc) | Gom về một setImmediate, không huỷ khi gỡ, getAll giữ Map cũ |
| 317 | [Thông báo desktop thay nhau theo tag](/blogs/facebook-notification-tag-replace) | Close của thông báo cũ xoá mục của thông báo mới, hẹn giờ không huỷ |
| 318 | [Đóng ô soạn bài rồi mở lại vẫn còn tệp đang tải](/blogs/facebook-composer-draft-resume) | Tệp dở về NEW nhưng mất id, GIF thành FILE, không lọc trùng |
| 319 | [Số bình luận đổi ngay mà chuỗi hiển thị không lệch](/blogs/facebook-comment-count-display) | Chỉ sửa chuỗi số trơn, "1,2K" đứng yên, cấp một trừ theo tổng |
| 320 | [Ghép ô soạn thành chuỗi và range mention](/blogs/facebook-draft-text-entities) | Thoát "@[" chỉ lần đầu, dấu cách và emoji làm range lệch |
| 321 | [Bộ nhớ snapshot cho debugger time travel](/blogs/facebook-debug-snapshot-ring) | length += làm mất bản mới nhất, ô trống, báo trước khi lưu |
| 322 | [Điều khiển toàn màn hình cho trình phát video](/blogs/facebook-fullscreen-controller) | isSupported luôn false, bốn tên sự kiện, Promise không ai bắt |
| 323 | [Giới hạn HD, UHD và ngưỡng MOS cho rendition](/blogs/facebook-rendition-restrictions) | Lùi về phần tử cuối, thiếu MOS thì còn một bản, cờ UHD tắt là bỏ trống |
| 324 | [Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks) | Regex từ chối %20 và tên miền tiếng Việt, nhận a..b.com |
| 325 | [Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style) | Ký tự trước con trỏ, ký tự đầu vùng chọn, kiểu chờ sống qua Enter |

Tất cả demo được gom trong một project Vite nhỏ: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns). Bạn có thể clone về chạy `npm install && npm run dev`, hoặc [mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) để sửa code ngay trên trình duyệt.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark" title="Demo facebook-patterns" loading="lazy" style="height: 560px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a></p>

## Điểm chung của các kỹ thuật

Đọc xong cả series, bạn sẽ thấy vài nguyên tắc Facebook lặp đi lặp lại:

- **Tách state khỏi React.** Toast, network status, logger đều là object/class thuần với `subscribe` + `getSnapshot`. React chỉ là một "view" cắm vào qua `useSyncExternalStore`. Nhờ vậy code nào cũng gọi được (`toast.push()` trong một hàm fetch chẳng hạn) và test được mà không cần render.
- **Dùng chung tài nguyên đắt.** Một IntersectionObserver cho hàng trăm element, một listener `keydown` cho mọi layer, một hàng đợi cho mọi log, một bản ghi module cho mọi lần `require`.
- **Làm muộn nhất có thể.** Factory chỉ chạy khi cần, observer chỉ được tạo khi có người observe, listener chỉ gắn khi có người subscribe.
- **Không tin trình duyệt 100%.** `navigator.onLine` có thể sai. `isIntersecting` chưa có nghĩa là người dùng đang xem. `unload` thường không chạy trên mobile.
- **Đo trước, tối ưu sau.** Rất nhiều module chỉ để log: thời gian chạy factory, exposure của gatekeeper, thời gian hiển thị, guard stack lúc lỗi.
- **Tận dụng thời gian chờ của người dùng.** Từ lúc đưa chuột lên nút tới lúc click thường mất vài trăm mili-giây. Đó là khoảng thời gian miễn phí để tải trước.

Bắt đầu với bài đầu tiên: [Shared IntersectionObserver](/blogs/facebook-shared-intersection-observer).

---

Bài này thuộc series **[Học từ mã nguồn Facebook](/series/facebook)** (326 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Phần 1*

- **Mở đầu: cách đọc code minify của Facebook** (bài này)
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




