---
title: 'Học từ Telegram #92: Nhận ra hình vẽ tay mà không cần máy học'
description: 'Vẽ một vòng tròn méo bằng ngón tay, giữ lại một nhịp, và nó thành hình tròn chuẩn. Telegram Android làm việc này bằng một thuật toán năm 2007 và 241 mẫu nặng 24 KB. Viết lại bằng TypeScript, chạy dưới một mili giây.'
date: '2027-01-02T01:25'
series: telegram
seriesOrder: 92
author: hunghg255
image: https://blog.hunghg.me/blogs/tg-unistroke.png
tags: ['telegram', 'algorithms', 'canvas', 'gestures', 'geometry']
---

Vẽ lên ảnh trong Telegram: khoanh một vòng tròn nguệch ngoạc quanh thứ gì đó, giữ ngón tay lại một nhịp, và nét vẽ nắn thành hình tròn hoàn hảo. Mũi tên, ngôi sao, hình chữ nhật cũng vậy.

Nghe như việc của một mạng nơ-ron. Thực ra đó là một thuật toán mười lăm phút đọc xong, tên là **$1 Unistroke Recognizer**, công bố năm 2007. Ý tưởng: nắn mọi nét vẽ về cùng một tư thế, rồi đo khoảng cách tới từng mẫu.

> [!TIP]
> **Tóm tắt**
> - Rải lại nét thành 48 điểm cách đều. Vẽ nhanh hay chậm không còn khác nhau.
> - Xoay, co giãn, dời về cùng một khung. Vẽ to, nhỏ, nghiêng cũng như nhau.
> - Điểm số là khoảng cách trung bình giữa 48 cặp điểm. Dưới 0,8 thì giữ nguyên nét vẽ.
> - Thêm một hình mới là thêm một mẫu, không phải huấn luyện lại gì.

<iframe class="demo-frame" src="/demos/web-patterns/index.html?theme=dark#/tg-unistroke" title="Demo tg-unistroke" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/web-patterns/index.html#/tg-unistroke" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns?file=src/lib/tgUnistroke.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/web-patterns/src/lib/tgUnistroke.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Thử vẽ từng hình, rồi vẽ một thứ không có trong danh sách. Bảng điểm cho thấy nó phân vân giữa những gì.

## Telegram làm thế nào?

[ShapeDetector](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/Paint/ShapeDetector.java#L222-L283) của bản Android chạy trên một luồng riêng. Nét vẽ ngừng thay đổi [150 ms](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/Paint/ShapeDetector.java#L88-L89) là nó bắt đầu:

```java
initialPoints = resample(initialPoints, pointsCount);
points = fullClone(initialPoints);
rotate(points, indicativeAngle(points));
Point centroid = centroid(points);
translate(points, -centroid.x, -centroid.y);
scale(points, squareSize);
```

Rồi so với [mẫu đọc từ file shapes.dat](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/Paint/ShapeDetector.java#L162-L179). Tôi đếm thử file đó: 24.100 byte, **241 mẫu**, mỗi mẫu 48 điểm, mỗi toạ độ một byte. Hơn nửa là mũi tên (129 mẫu). Tôi đoán vì mũi tên là hình mỗi người vẽ một kiểu.

Nhóm phát triển thu mẫu ngay trong app. Có một [chế độ học](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/Paint/ShapeDetector.java#L504-L506) ẩn: vẽ một nét nó không nhận ra, một hộp thoại hỏi "Shape?", và nét đó thành mẫu mới.

### Một dấu trừ bị thiếu?

Thuật toán gốc xoay nét đi **trừ** góc hiện tại, để góc thành 0. [Bản Swift trong mã nguồn iOS](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/DrawingUI/Sources/Unistroke.swift#L16-L17) làm đúng thế: `byRadians: -radians`. Bản Android ở trên thì xoay **cộng**. Vẽ nghiêng thêm 20° sẽ thành lệch 40°, thay vì 0.

Nó vẫn chạy tốt, vì hai thứ bù lại: khoảng dò góc [rộng ±90°](https://github.com/DrKLO/Telegram/blob/6121048fa2/TMessagesProj/src/main/java/org/telegram/ui/Components/Paint/ShapeDetector.java#L216-L218) (thuật toán gốc và bản Swift dùng ±45°), và 241 mẫu phủ sẵn nhiều hướng. Tôi không biết đây là cố ý hay nhầm. Còn bản Swift thì ở commit tôi đọc, [đoạn gọi nó đang bị comment](https://github.com/TelegramMessenger/Telegram-iOS/blob/4334a025cf/submodules/DrawingUI/Sources/DrawingView.swift#L300-L330).

## Cơ chế bên dưới

Bốn bước nắn, mỗi bước xoá đi một kiểu khác biệt:

| bước | xoá khác biệt về |
| --- | --- |
| rải lại điểm | tốc độ tay, tần số của màn hình cảm ứng |
| xoay theo điểm đầu | độ nghiêng |
| co về ô vuông 250 × 250 | kích thước và tỉ lệ |
| dời tâm về gốc | vị trí |

Xoay theo điểm đầu chỉ gần đúng, nên bước so còn dò thêm góc khớp nhất trong ±45°. Dò từng 2° một thì phải tính 45 lần. Khoảng cách theo góc là một đường cong một đáy, nên dùng được **lát cắt vàng**: mỗi bước bỏ đi 38% khoảng dò mà chỉ tính thêm **một** góc mới. Khoảng mười lần tính là ra góc chính xác tới 2°.

Cả việc nhận dạng với 10 mẫu mất **0,3 ms** trong Node 22.24 trên máy ảo Xeon 2,1 GHz.

## Viết lại

```ts title=src/lib/tgUnistroke.ts
/** Rải lại nét thành `count` điểm cách đều: vẽ nhanh hay chậm cũng ra như nhau. */
export function resample(points: Point[], count = COUNT): Point[] {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i]);
  const step = total / (count - 1);
  const out = [points[0]];
  let walked = 0;
  for (let i = 1; i < points.length && out.length < count - 1; i++) {
    const length = distance(points[i - 1], points[i]);
    // một đoạn dài có thể chứa nhiều điểm mới
    while (length && walked + length >= step * out.length && out.length < count - 1) {
      const t = (step * out.length - walked) / length;
      out.push({ x: points[i - 1].x + t * (points[i].x - points[i - 1].x), y: points[i - 1].y + t * (points[i].y - points[i - 1].y) });
    }
    walked += length;
  }
  while (out.length < count) out.push(points[points.length - 1]);
  return out;
}

/** Xoay cho điểm đầu nằm đúng hướng, co về ô vuông, dời tâm về gốc. */
export function normalize(stroke: Point[]): Point[] {
  const points = resample(stroke);
  const c = center(points);
  const angle = -Math.atan2(c.y - points[0].y, c.x - points[0].x);
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const turned = points.map(({ x, y }) => ({ x: (x - c.x) * cos - (y - c.y) * sin, y: (x - c.x) * sin + (y - c.y) * cos }));
  const xs = turned.map((p) => p.x);
  const ys = turned.map((p) => p.y);
  // || 1: một nét thẳng tuyệt đối có bề cao bằng 0
  const scaleX = SIZE / (Math.max(...xs) - Math.min(...xs) || 1);
  const scaleY = SIZE / (Math.max(...ys) - Math.min(...ys) || 1);
  const scaled = turned.map((p) => ({ x: p.x * scaleX, y: p.y * scaleY }));
  const shift = center(scaled);
  return scaled.map((p) => ({ x: p.x - shift.x, y: p.y - shift.y }));
}

/** Tìm góc khớp nhất bằng lát cắt vàng: mỗi bước chỉ tính thêm một góc. */
function bestDistance(points: Point[], template: Point[], range = Math.PI / 4, precision = Math.PI / 90) {
  let [low, high] = [-range, range];
  let x1 = high - GOLDEN * (high - low);
  let x2 = low + GOLDEN * (high - low);
  let f1 = distanceAt(points, template, x1);
  let f2 = distanceAt(points, template, x2);
  while (high - low > precision) {
    if (f1 < f2) {
      [high, x2, f2] = [x2, x1, f1];
      x1 = high - GOLDEN * (high - low);
      f1 = distanceAt(points, template, x1);
    } else {
      [low, x1, f1] = [x1, x2, f2];
      x2 = low + GOLDEN * (high - low);
      f2 = distanceAt(points, template, x2);
    }
  }
  return Math.min(f1, f2);
}

/** Điểm 0..1 cho từng mẫu, cao nhất đứng đầu. Dưới 0,8 thì nên coi như không nhận ra. */
export function recognize(stroke: Point[], templates: Template[]) {
  const points = normalize(stroke);
  return templates
    .map(({ name, points: template }) => ({ name, score: 1 - bestDistance(points, template) / HALF_DIAGONAL }))
    .sort((a, b) => b.score - a.score);
}
```

::: spoiler Xem toàn bộ src/lib/tgUnistroke.ts

```ts title=src/lib/tgUnistroke.ts
/**
 * Nhận ra hình vẽ tay một nét: so nét với vài mẫu, không cần máy học.
 * Theo ý tưởng ShapeDetector của Telegram Android (thuật toán $1 Unistroke Recognizer). Viết lại từ đầu.
 */
export interface Point {
  x: number;
  y: number;
}
export interface Template {
  name: string;
  points: Point[];
}

const COUNT = 48;
const SIZE = 250;
const HALF_DIAGONAL = (SIZE * Math.SQRT2) / 2;
const GOLDEN = (Math.sqrt(5) - 1) / 2;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Rải lại nét thành `count` điểm cách đều: vẽ nhanh hay chậm cũng ra như nhau. */
export function resample(points: Point[], count = COUNT): Point[] {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i]);
  const step = total / (count - 1);
  const out = [points[0]];
  let walked = 0;
  for (let i = 1; i < points.length && out.length < count - 1; i++) {
    const length = distance(points[i - 1], points[i]);
    // một đoạn dài có thể chứa nhiều điểm mới
    while (length && walked + length >= step * out.length && out.length < count - 1) {
      const t = (step * out.length - walked) / length;
      out.push({ x: points[i - 1].x + t * (points[i].x - points[i - 1].x), y: points[i - 1].y + t * (points[i].y - points[i - 1].y) });
    }
    walked += length;
  }
  while (out.length < count) out.push(points[points.length - 1]);
  return out;
}

function center(points: Point[]): Point {
  return { x: points.reduce((sum, p) => sum + p.x, 0) / points.length, y: points.reduce((sum, p) => sum + p.y, 0) / points.length };
}

/** Xoay cho điểm đầu nằm đúng hướng, co về ô vuông, dời tâm về gốc. */
export function normalize(stroke: Point[]): Point[] {
  const points = resample(stroke);
  const c = center(points);
  const angle = -Math.atan2(c.y - points[0].y, c.x - points[0].x);
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const turned = points.map(({ x, y }) => ({ x: (x - c.x) * cos - (y - c.y) * sin, y: (x - c.x) * sin + (y - c.y) * cos }));
  const xs = turned.map((p) => p.x);
  const ys = turned.map((p) => p.y);
  // || 1: một nét thẳng tuyệt đối có bề cao bằng 0
  const scaleX = SIZE / (Math.max(...xs) - Math.min(...xs) || 1);
  const scaleY = SIZE / (Math.max(...ys) - Math.min(...ys) || 1);
  const scaled = turned.map((p) => ({ x: p.x * scaleX, y: p.y * scaleY }));
  const shift = center(scaled);
  return scaled.map((p) => ({ x: p.x - shift.x, y: p.y - shift.y }));
}

function distanceAt(points: Point[], template: Point[], angle: number) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const { x, y } = points[i];
    sum += Math.hypot(x * cos - y * sin - template[i].x, x * sin + y * cos - template[i].y);
  }
  return sum / points.length;
}

/** Tìm góc khớp nhất bằng lát cắt vàng: mỗi bước chỉ tính thêm một góc. */
function bestDistance(points: Point[], template: Point[], range = Math.PI / 4, precision = Math.PI / 90) {
  let [low, high] = [-range, range];
  let x1 = high - GOLDEN * (high - low);
  let x2 = low + GOLDEN * (high - low);
  let f1 = distanceAt(points, template, x1);
  let f2 = distanceAt(points, template, x2);
  while (high - low > precision) {
    if (f1 < f2) {
      [high, x2, f2] = [x2, x1, f1];
      x1 = high - GOLDEN * (high - low);
      f1 = distanceAt(points, template, x1);
    } else {
      [low, x1, f1] = [x1, x2, f2];
      x2 = low + GOLDEN * (high - low);
      f2 = distanceAt(points, template, x2);
    }
  }
  return Math.min(f1, f2);
}

/** Điểm 0..1 cho từng mẫu, cao nhất đứng đầu. Dưới 0,8 thì nên coi như không nhận ra. */
export function recognize(stroke: Point[], templates: Template[]) {
  const points = normalize(stroke);
  return templates
    .map(({ name, points: template }) => ({ name, score: 1 - bestDistance(points, template) / HALF_DIAGONAL }))
    .sort((a, b) => b.score - a.score);
}

/** Vài mẫu dựng bằng công thức, mỗi hình hai chiều vẽ. */
export function builtinTemplates(): Template[] {
  const corners = (list: number[][]) => list.map(([x, y]) => ({ x, y }));
  const shapes: Record<string, Point[]> = {
    'hình tròn': Array.from({ length: 49 }, (_, i) => ({ x: Math.sin((i / 48) * 2 * Math.PI), y: -Math.cos((i / 48) * 2 * Math.PI) })),
    'hình chữ nhật': corners([[0, 0], [3, 0], [3, 2], [0, 2], [0, 0]]),
    'tam giác': corners([[1, 0], [2, 1.8], [0, 1.8], [1, 0]]),
    'ngôi sao': Array.from({ length: 6 }, (_, i) => ({ x: Math.sin(i * 0.8 * Math.PI), y: -Math.cos(i * 0.8 * Math.PI) })),
    'mũi tên': corners([[0, 0], [10, 0], [7, -3], [10, 0], [7, 3]]),
  };
  return Object.entries(shapes).flatMap(([name, points]) => [
    { name, points: normalize(points) },
    { name, points: normalize([...points].reverse()) },
  ]);
}
```

:::

## Đi qua code

- **`resample` không chèn vào mảng đang duyệt.** Cả hai bản của Telegram làm thế (`initialPoints.add(i, newPoint)`), đúng như bài báo gốc. Mỗi lần chèn là dời phần đuôi. Ở đây tính thẳng vị trí của điểm thứ `k` trên đường đi.
- **Mỗi hình hai mẫu:** một thuận, một ngược chiều. Thuật toán nhạy với chiều vẽ, nên phải dạy cả hai.
- **`|| 1`** khi co giãn: một nét thẳng tuyệt đối có bề cao bằng 0, và chia cho 0 cho ra `NaN` lan khắp nơi.
- **Trả về cả bảng điểm.** Giao diện cần biết kẻ về nhì để quyết định có nên hỏi lại không.

**Khác bản gốc:** năm hình dựng bằng công thức thay cho 241 mẫu người thật vẽ. Nhận tốt nét vẽ tử tế, kém hơn với nét ẩu.

## Edge case và cạm bẫy

- **Điểm bắt đầu khác nhau.** Hình chữ nhật bắt đầu từ giữa cạnh không giống mẫu bắt đầu từ góc. Đây là lý do thật sự cần nhiều mẫu.
- **Co về ô vuông làm mất tỉ lệ.** Nó không phân biệt được hình vuông với hình chữ nhật, hay hình tròn với hình bầu dục. Nhận xong hình rồi thì lấy tỉ lệ từ nét gốc, như demo đang làm.
- **Nét gần thẳng** bị kéo giãn thành một mớ nhiễu cao 250. Kiểm tỉ lệ hai cạnh trước và coi đó là đường thẳng.
- **Nhầm còn tệ hơn không nhận.** Người dùng vẽ chữ "O" không muốn nó thành hình tròn. Telegram đòi bạn giữ tay lại, và đó mới là phần thiết kế quan trọng nhất.

## Dùng trong dự án

Bảng trắng, ghi chú trên ảnh, ký hiệu tắt bằng cử chỉ (vẽ chữ "V" để đánh dấu xong), trò chơi. Mẫu là dữ liệu, nên để người dùng tự thêm cử chỉ của họ bằng cách vẽ một lần.

## Kiểm thử

Sinh nét vẽ run tay từ công thức: méo, nghiêng tới 35°, đổi chiều, bỏ bớt điểm. Cố định hạt ngẫu nhiên để lần nào cũng như nhau.

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts title=src/lib/tgUnistroke.test.ts
import { expect, it } from 'vitest';
import { builtinTemplates, normalize, recognize, resample, type Point } from './tgUnistroke';

const templates = builtinTemplates();
/** Nét run tay: méo, xoay, phóng to, số điểm không đều. */
function sketch(corners: Point[], angle: number, noise: number, seed: number) {
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5;
  return resample(corners, 90)
    .filter((_, i) => i % 7 !== 3)
    .map(({ x, y }) => ({
      x: 200 + (x * Math.cos(angle) - y * Math.sin(angle)) * 60 + random() * noise,
      y: 200 + (x * Math.sin(angle) + y * Math.cos(angle)) * 60 + random() * noise,
    }));
}
const shapes: Record<string, Point[]> = {
  'hình tròn': Array.from({ length: 40 }, (_, i) => ({ x: Math.sin((i / 39) * 6.28), y: -1.1 * Math.cos((i / 39) * 6.28) })),
  'hình chữ nhật': [[0, 0], [2.6, 0.1], [2.5, 2], [0.1, 1.9], [0, 0]].map(([x, y]) => ({ x, y })),
  'tam giác': [[1, 0], [2.1, 1.9], [0, 1.8], [1, 0]].map(([x, y]) => ({ x, y })),
  'ngôi sao': Array.from({ length: 6 }, (_, i) => ({ x: Math.sin(i * 2.513), y: -Math.cos(i * 2.513) })),
  'mũi tên': [[0, 0], [4, 0.1], [2.9, -1.1], [4, 0], [3, 1.2]].map(([x, y]) => ({ x, y })),
};

it('nhận đúng hình dù vẽ nghiêng, vẽ ngược và run tay', () => {
  for (const [name, corners] of Object.entries(shapes)) {
    for (const angle of [-0.5, 0, 0.6])
      for (const points of [corners, [...corners].reverse()]) {
        const [best] = recognize(sketch(points, angle, 5, 9), templates);
        expect(best.name).toBe(name);
        expect(0.8).toBeLessThan(best.score);
      }
  }
});

it('rải lại đủ số điểm, kể cả khi nét chỉ có hai điểm', () => {
  expect(resample([{ x: 0, y: 0 }, { x: 47, y: 0 }]).map((p) => Math.round(p.x))).toEqual(Array.from({ length: 48 }, (_, i) => i));
  expect(normalize([{ x: 0, y: 0 }, { x: 9, y: 0 }]).every((p) => Number.isFinite(p.x + p.y))).toBe(true);
});
```

:::

## So với thư viện và chuẩn web

- **$P và $Q Recognizer** của cùng nhóm tác giả bỏ thứ tự điểm, nên nhận được hình nhiều nét và không quan tâm chiều vẽ.
- **Máy học** (bộ dữ liệu Quick, Draw!) nhận được hàng trăm loại hình, đổi lại vài trăm KB tới vài MB và khó thêm một hình của riêng bạn.
- **`perfect-freehand`** lo việc khác: làm nét vẽ đẹp lên mà không đổi nó thành hình.
- **[Web lớn #28](/blogs/web-unified-pointer-gestures)** bàn về phần thu nhận cử chỉ chuột và cảm ứng.

## Nguồn

Đọc từ [Telegram cho Android](https://github.com/DrKLO/Telegram/tree/6121048fa2) (giấy phép GPL-2.0), [Telegram cho iOS](https://github.com/TelegramMessenger/Telegram-iOS/tree/4334a025cf) (giấy phép GPL-2.0), bản mã nguồn tháng 12/2026. Đoạn trích trong bài là của các repo đó. Code ở phần "Viết lại" là viết mới để giải thích ý tưởng.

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
- [#88 Nhịp tim co giãn theo độ trễ](/blogs/telegram-heartbeat)
- [#89 Mốc liền mạch: việc xong lộn xộn vẫn an toàn](/blogs/telegram-prefix-commit)
- [#90 Nhớ những mẩu đã mở được file](/blogs/telegram-startup-parts)

*Phần 15: đồ hoạ và tương tác*

- [#91 Kính lỏng trong một shader](/blogs/telegram-liquid-glass)
- **#92 Nhận ra hình vẽ tay không cần máy học** (bài này)
- [#93 Làm rõ ảnh tối theo 16 ô](/blogs/telegram-clahe)
- [#94 Trích dẫn bám chỗ cũ khi tin bị sửa](/blogs/telegram-quote-anchor)

:::

Code + demo: [`examples/web-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/web-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/web-patterns)
