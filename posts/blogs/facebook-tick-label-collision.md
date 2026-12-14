---
title: 'Học từ Facebook #257: Vạch trục khi nhãn rút gọn bị trùng, bớt dần số vạch tới khi mỗi nhãn một khác'
description: 'Trục số chia bước 50 từ 1000 tới 1600 là đẹp, cho tới khi nhãn được rút gọn thành "1,1K": 1050 và 1100 in ra giống hệt nhau. SpectrumBaseNumberScale, một lớp thang đo trong thư viện biểu đồ nội bộ của Facebook, kiểm tra nhãn sau khi định dạng và gọi lại với ít vạch hơn khi có hai nhãn liền nhau trùng. Bài này đọc cách nó chọn bước, nới miền theo độ lớn của hai đầu, ba chỗ tính toán đáng ngờ, và viết lại có test.'
date: '2026-12-17T16:30'
series: facebook
seriesOrder: 257
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-tick-label-collision.png
tags: ['facebook', 'chart', 'dataviz', 'algorithm', 'number-format']
---

[#64](/blogs/facebook-nice-axis-ticks) đã đọc cách Candela, một thư viện biểu đồ của Facebook, chọn bước trục "đẹp" dạng {1, 2, 5} × 10^k. Bài này đọc một thư viện khác trong cùng codebase, Spectrum, có cùng thuật toán chọn bước nhưng giải thêm một vấn đề Candela không gặp: **nhãn sau khi rút gọn bị trùng**.

Biểu đồ lượt xem từ 1000 tới 1600, muốn khoảng 12 vạch. Thuật toán chọn bước 50, ra các vạch `1000, 1050, 1100, …`. Bảng điều khiển hiển thị số gọn: một chữ số thập phân và hậu tố K. Vạch 1050 thành "1,1K" (làm tròn 1,05 lên), vạch 1100 cũng thành "1,1K". Trục có hai nhãn "1,1K" cạnh nhau, người đọc không biết vạch nào là vạch nào.

Có thể sửa bằng cách định dạng nhãn với nhiều chữ số hơn. Nhưng bảng điều khiển muốn mọi trục cùng kiểu số gọn. Spectrum chọn cách khác: giữ định dạng, bớt vạch.

> [!TIP]
> **Tóm tắt**
> - Bước = luỹ thừa 10 ngay dưới `span / count`, nhân 10, 5 hoặc 2 theo tỉ lệ `count × step / span` so với 0,15, 0,35, 0,75. Giống Candela.
> - Vạch là bội của bước trong miền. Sau khi định dạng, nếu có hai nhãn liền nhau giống hệt thì gọi lại chính hàm với `count - 1`.
> - Còn tối đa 2 vạch thì trả `[start, giữa, stop]` khi `count > 2` và `stop > 1`, không thì `[start, stop]`. Bản dự phòng này không kiểm tra trùng nhãn.
> - Nới miền làm tròn mỗi đầu theo **độ lớn của chính đầu đó**, `10^(round(log10|x|) - 1)`, không theo khoảng cách. Dữ liệu 1 000 000 tới 1 003 000 thành trục 1m tới 1,1m.
> - Tham số "số chữ số thập phân" được áp cả vào **số mũ** khi tìm luỹ thừa 10, nên với 1 chữ số thập phân, bước có thể là 12,6. Đầu `stop` âm được làm tròn về phía 0, nên vạch cuối có thể nằm ngoài miền.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/tick-labels" title="Demo vạch trục khi nhãn rút gọn bị trùng" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/tick-labels" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/tickLabels.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/tickLabels.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo vẽ một trục với bốn bộ dữ liệu. Chọn "Lượt xem 1 000 tới 1 600" và "12 vạch": ô "Số vạch đã thử" ghi `12 → 11 → 10 → 9`, trục còn 7 vạch bước 100, dòng dưới so với nhãn đầy đủ (không rút gọn thì không trùng và giữ bước 50). "Doanh thu 3,7 tới 71,2" cho thấy miền được nới thành 0 tới 80. "Người theo dõi 1 000 000 tới 1 003 000" phải thử từ 12 xuống tới 1 và rơi vào bản dự phòng chỉ còn hai vạch, miền bị nới thành 1m tới 1,1m. Với "Chênh lệch -47 tới -13", bấm "Nới miền: tắt" rồi "Bật lỗi gốc": vạch -10 xuất hiện với chấm đỏ, nằm ngoài miền.

## Facebook làm thế nào?

Tính bước, với `shift = 10^decimals` lấy từ tham số khởi tạo:

```js
// SpectrumBaseNumberScale (rút gọn, tên đặt lại)
function stepInfo(scale, count) {
  const dom = scale.domain();
  let start = dom[0], stop = dom[dom.length - 1];
  const span = stop - start;
  if (stop < start) { start = stop; stop = dom[0]; }
  let step = scale.ceilToFixed(Math.pow(10, scale.floorToFixed(Math.log(span / count) / Math.LN10)));
  const r = (count * step) / span;
  if (r <= 0.15) step *= 10; else if (r <= 0.35) step *= 5; else if (r <= 0.75) step *= 2;
  return { start, stop, span, step };
}
// ceilToFixed(x) = Math.ceil(x * shift) / shift; floorToFixed tương tự
```

Sinh vạch và kiểm tra nhãn trùng:

```js
// SpectrumBaseNumberScale.ticks (rút gọn)
scale.ticks = function (count) {
  const { start, stop, span, step } = stepInfo(scale, count);
  const si = start > 0 ? 1 : -1, sj = stop > 0 ? 1 : -1;
  let t = range(si * Math.ceil(Math.abs(start / step)) * step,
                sj * Math.floor(Math.abs(stop / step)) * step + step * 0.5, step);
  if (t[0] < start) t.shift();
  const dup = t.map(scale.tickFormat()).some((label, i, all) => i > 0 && label == all[i - 1]);
  if (dup) t = scale.ticks(count - 1);
  if (t.length <= 2) return count > 2 && stop > 1 ? [start, start + span / 2, stop] : [start, stop];
  return t;
};
```

Nới miền:

```js
// SpectrumBaseNumberScale.nice (rút gọn)
const magnitude = (x) => (x === 0 ? 0 : Math.pow(10, Math.round(Math.log(Math.abs(x)) / Math.LN10) - 1));
scale.nice = function () {
  let [lo, hi] = [scale.domain()[0], scale.domain().at(-1)];
  const d = Math.max(magnitude(lo), magnitude(hi), 1 / scale.shift());
  if (d === 0) { lo = 0; hi = 1; }
  else if (lo == hi) { hi = Math.ceil(hi / d) * d; lo = hi - d; if (hi >= 0) { lo = Math.max(lo, 0); hi = Math.max(hi, d); } }
  else if (lo < hi) { lo = Math.floor(lo / d) * d; hi = Math.ceil(hi / d) * d; }
  else { lo = Math.ceil(lo / d) * d; hi = Math.floor(hi / d) * d; }
  return scale.domain([lo, hi]);
};
```

Định dạng mặc định là `shortIntegerFormatter` của `SpectrumNumberUtilities`: từ 1000 trở lên chia cho 10³, 10⁶, 10⁹, làm tròn một chữ số thập phân, thêm "K", "m", "b"; dưới 1000 thì làm tròn số nguyên và thêm dấu phân cách hàng nghìn.

## Bên trong: vì sao bớt vạch thì hết trùng

Hai nhãn liền nhau trùng nghĩa là bước nhỏ hơn độ phân giải của định dạng. "1,1K" có độ phân giải 100 (một chữ số thập phân của nghìn). Bước 50 nhỏ hơn 100, nên chắc chắn có cặp vạch rơi vào cùng một nhãn.

Bớt một vạch làm `span / count` lớn lên một chút. Bước chỉ nhảy theo các mức rời rạc 1, 2, 5, 10 nhân luỹ thừa 10, nên vài lần bớt đầu thường cho lại cùng bước 50 (với 12, 11, 10 vạch). Tới 9 vạch thì tỉ lệ `9 × 10 / 600 = 0,15` chạm ngưỡng, bước nhảy thẳng lên 100, và nhãn hết trùng. Ô "Số vạch đã thử" trong demo cho thấy đúng bốn lần gọi đó.

Đệ quy luôn dừng: `count` giảm mỗi lần, và khi `count` tới 0 thì `span / 0` là vô cực, bước vô cực, `range` rỗng, không có nhãn nào để trùng. Với miền 1m tới 1,1m, không bước nào trong khoảng 1 tới 12 vạch cho nhãn khác nhau ngoài bước 100 000 (chỉ còn hai vạch), nên hàm rơi xuống bản dự phòng `[start, stop]`.

Phép nới miền theo độ lớn từng đầu là chỗ khác Candela. Candela nới theo bước, nên miền mới vừa khít dữ liệu cộng tối đa một bước. Spectrum làm tròn mỗi đầu về hai chữ số có nghĩa của chính nó: 71,2 có độ lớn 10, thành 80; 3,7 có độ lớn 1, nhưng lấy chung `d = max(...)` nên cũng làm tròn theo 10, thành 0. Cách này cho miền "tròn" dễ đọc với dữ liệu bắt đầu gần 0, nhưng ép phẳng dữ liệu biến thiên nhỏ quanh một số lớn.

## Viết lại

Bản viết lại tách các hàm thuần (`tickStep`, `ticks`, `niceDomain`, `shortFormat`), trả về cả danh sách số vạch đã thử, sửa cách làm tròn đầu âm, và giữ tuỳ chọn để chạy lại cách gốc.

::: spoiler `src/lib/tickLabels.ts`: bước, vạch có kiểm tra trùng nhãn, nới miền, định dạng rút gọn
```ts /**
 * Vạch trục số cho biểu đồ khi nhãn được rút gọn (1,2K, 3,4m): bước "đẹp", nới miền theo độ lớn,
 * và bớt số vạch khi hai nhãn liền nhau in ra giống hệt.
 *
 * - Bước: luỹ thừa 10 ngay dưới `span / count`, rồi nhân 10, 5 hoặc 2 theo tỉ lệ `count * step / span`
 *   so với 0,15, 0,35 và 0,75.
 * - Vạch: bội của bước nằm trong [start, stop]. Nếu định dạng rút gọn làm hai vạch liền nhau trùng nhãn
 *   (1200 và 1240 đều thành "1,2K") thì gọi lại với `count - 1`, tới khi hết trùng.
 * - Còn tối đa 2 vạch thì trả [start, giữa, stop] (khi count > 2 và stop > 1) hoặc [start, stop].
 * - Nới miền: làm tròn hai đầu theo **độ lớn của chính hai đầu** (10^(round(log10|x|) - 1)), không theo
 *   khoảng cách. Hai đầu bằng nhau thì mở một bước về phía 0.
 * - Bản gốc làm tròn đầu `stop` âm về phía 0 (`-floor(|stop| / step)`), nên miền toàn số âm có thể có
 *   vạch cuối lớn hơn `stop`. Ở đây dùng `floor(stop / step)` cho mọi dấu; `legacyNegative: true` giữ
 *   cách gốc để so.
 *
 * Ý tưởng từ SpectrumBaseNumberScale và SpectrumNumberUtilities của Facebook. Đây là bản viết lại.
 */

const fmt1 = (n: number) => {
  const r = Math.round(n * 10) / 10;
  return r.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
};

/** Rút gọn số nguyên: một chữ số thập phân, hậu tố K, m, b. */
export function shortFormat(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return fmt1(n / 1e9) + 'b';
  if (a >= 1e6) return fmt1(n / 1e6) + 'm';
  if (a >= 1e3) return fmt1(n / 1e3) + 'K';
  return Math.round(n).toLocaleString('vi-VN');
}

export interface TickOptions {
  /** Số chữ số thập phân của giá trị (bản gốc gọi là shift = 10^decimals). */
  decimals?: number;
  format?: (n: number) => string;
  legacyNegative?: boolean;
}

const ceilTo = (x: number, shift: number) => Math.ceil(x * shift) / shift;
const floorTo = (x: number, shift: number) => Math.floor(x * shift) / shift;

export function tickStep(lo: number, hi: number, count: number, decimals = 0): number {
  if (hi < lo) [lo, hi] = [hi, lo];
  const span = hi - lo;
  const shift = 10 ** decimals;
  let step = ceilTo(10 ** floorTo(Math.log10(span / count), shift), shift);
  const r = (count * step) / span;
  if (r <= 0.15) step *= 10;
  else if (r <= 0.35) step *= 5;
  else if (r <= 0.75) step *= 2;
  return step;
}

function range(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  if (!(step > 0) || !Number.isFinite(step)) return out;
  const n = Math.ceil((to - from) / step);
  for (let i = 0; i < n; i++) out.push(+(from + i * step).toPrecision(12));
  return out;
}

export interface TickResult {
  ticks: number[];
  /** Các số vạch đã thử, theo thứ tự. */
  tries: number[];
}

export function ticks(lo: number, hi: number, count: number, o: TickOptions = {}): TickResult {
  const format = o.format ?? shortFormat;
  const tries: number[] = [];
  const run = (c: number): number[] => {
    tries.push(c);
    let start = lo,
      stop = hi;
    if (stop < start) [start, stop] = [stop, start];
    const span = stop - start;
    const step = tickStep(start, stop, c, o.decimals ?? 0);
    let first: number, last: number;
    if (o.legacyNegative) {
      const si = start > 0 ? 1 : -1,
        sj = stop > 0 ? 1 : -1;
      first = si * Math.ceil(Math.abs(start / step)) * step;
      last = sj * Math.floor(Math.abs(stop / step)) * step;
    } else {
      first = Math.ceil(start / step) * step;
      last = Math.floor(stop / step) * step;
    }
    const t = range(first, last + step * 0.5, step);
    if (t[0] < start) t.shift();
    const labels = t.map(format);
    if (labels.some((l, i) => i > 0 && l === labels[i - 1])) return run(c - 1);
    if (t.length <= 2) return c > 2 && stop > 1 ? [start, start + span / 2, stop] : [start, stop];
    return t;
  };
  return { ticks: run(count), tries };
}

/** Độ lớn để làm tròn một đầu miền: 10^(round(log10|x|) - 1). */
export const magnitude = (x: number) => (x === 0 ? 0 : 10 ** (Math.round(Math.log10(Math.abs(x))) - 1));

export function niceDomain(lo: number, hi: number, decimals = 0): [number, number] {
  const d = Math.max(magnitude(lo), magnitude(hi), 1 / 10 ** decimals);
  if (lo === hi) {
    let b = Math.ceil(hi / d) * d,
      a = b - d;
    if (b >= 0) {
      a = Math.max(a, 0);
      b = Math.max(b, d);
    }
    return [a, b];
  }
  if (lo < hi) return [Math.floor(lo / d) * d, Math.ceil(hi / d) * d];
  return [Math.ceil(lo / d) * d, Math.floor(hi / d) * d];
}
```
:::

## Đi qua code

**`shortFormat`** chép quy tắc của `shortIntegerFormatter`, dùng `toLocaleString('vi-VN')` thay cho bảng phân cách của Facebook. Ngưỡng dùng giá trị tuyệt đối nên số âm cũng được rút gọn.

**`tickStep(lo, hi, count, decimals)`** giữ nguyên phép tính gốc, kể cả chỗ áp `decimals` vào số mũ. Tôi giữ để ai so với bản gốc ra cùng số; mục cạm bẫy nói cách sửa.

**`ticks`** có hàm trong `run(c)` gọi đệ quy và đẩy `c` vào `tries`. Hai đầu dải vạch là `Math.ceil(start / step) * step` và `Math.floor(stop / step) * step`, đúng cho mọi dấu. `legacyNegative: true` dùng lại cách nhân dấu của bản gốc. `range` tự viết, nhân `i * step` rồi `toPrecision(12)` để `0,1 + 0,2` không thành `0,30000000000000004` trên trục.

**`niceDomain`** chép đúng bốn nhánh. Nhánh `d === 0` của bản gốc bị bỏ vì không bao giờ xảy ra: `1 / shift` luôn dương nên `d` luôn dương.

## Tại sao không làm cách khác?

- **Định dạng nhãn theo bước** (bước 50 thì in đủ chữ số tới hàng chục: "1,05K"). Đây là cách d3 làm với `tickFormat(count, specifier)`: độ chính xác của nhãn suy từ bước. Đúng hơn về thông tin, nhưng các trục trên cùng bảng điều khiển có kiểu số khác nhau.
- **Bỏ bớt nhãn mà giữ vạch** (chỉ in nhãn ở vạch chẵn). Phổ biến cho trục thời gian, nhưng vạch không nhãn vẫn gây câu hỏi "vạch này là bao nhiêu".
- **Xoá nhãn trùng sau khi sinh.** Giữ "1K, 1,1K, 1,2K" từ dãy "1K, 1,1K, 1,1K, 1,2K, …" làm khoảng cách giữa các vạch có nhãn không đều.
- **Tìm bước trực tiếp từ độ phân giải** của định dạng (bước tối thiểu 100 khi nhãn là "x,yK"). Nhanh hơn đệ quy, nhưng phải biết trước cấu trúc của hàm định dạng. Đệ quy với hàm định dạng bất kỳ thì không cần biết.

## Edge case và cạm bẫy

- **Số chữ số thập phân áp vào số mũ.** Với `decimals = 1`, `floorToFixed(log10(14))` là `1,1` thay vì `1`, nên luỹ thừa 10 thành `10^1,1 = 12,59`, làm tròn lên `12,6`. Tỉ lệ `5 × 12,6 / 70 = 0,9` không chạm ngưỡng nào, bước giữ 12,6: trục 0 tới 70 có vạch `0, 12,6, 25,2, …`. Tôi đoán ý định là chỉ làm tròn bước theo số chữ số thập phân; sửa bằng `Math.floor(log10(...))` cho số mũ và giữ `ceilToFixed` cho bước.
- **Không truyền `decimals` với dữ liệu thập phân.** `ceilToFixed(0,1)` với `shift = 1` là 1, nên miền 0 tới 1,4 không bao giờ có bước dưới 1, và trục rơi vào bản dự phòng `[0, 0,7, 1,4]`. Truyền `decimals` thì phải truyền cả hàm định dạng có số thập phân, vì `shortFormat` làm tròn số dưới 1000 về số nguyên: mọi vạch thành "0" và hàm lại rơi vào bản dự phòng.
- **Đầu `stop` âm.** `-floor(|−13| / 10) × 10 = -10`, lớn hơn `stop`. Dải vạch chạy tới -10, và chỉ đầu dưới được kiểm tra (`t[0] < start`). Với miền đã nới thì hai đầu là bội của bước nên không thấy lỗi; tắt nới miền là thấy.
- **Bản dự phòng không kiểm tra trùng.** `[start, giữa, stop]` với miền 1m tới 1,1m là `1m, 1,1m, 1,1m` (1,05m làm tròn lên). Hàm chỉ trả bản này khi `count > 2`, mà đệ quy giảm `count` tới 1 nên lần gọi ngoài cùng nhận `[start, stop]`. Nhưng gọi thẳng với miền khác có thể gặp.
- **Sai số dấu phẩy động khi nới miền.** `0,3 / 0,1` là `2,9999999999999996`, nên `Math.floor` ra 2 và miền 0,3 tới 0,9 thành 0,2 tới 0,9. Bản gốc có cùng phép chia; muốn chắc thì làm tròn thương tới vài chữ số trước khi `floor`.
- **Đệ quy sâu.** Mỗi lần gọi lại định dạng toàn bộ nhãn. Với 12 vạch thì không đáng kể; với trục do người dùng đặt 100 vạch thì là 100 lần gọi, mỗi lần định dạng tới 100 nhãn.

## Dùng trong dự án

Dùng với SVG hoặc canvas tự vẽ, hoặc làm `tickValues` cho thư viện biểu đồ:

```ts
import { niceDomain, shortFormat, ticks } from './tickLabels';

const [lo, hi] = niceDomain(Math.min(...values), Math.max(...values));
const { ticks: t } = ticks(lo, hi, Math.floor(chartHeight / 40));
axis.tickValues(t).tickFormat(shortFormat);
```

Nếu dữ liệu biến thiên nhỏ quanh một số lớn (giá cổ phiếu, nhiệt độ), đừng dùng `niceDomain`: nới theo bước như [#64](/blogs/facebook-nice-axis-ticks) giữ dữ liệu chiếm phần lớn trục.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { niceDomain, shortFormat, tickStep, ticks } from './tickLabels';

describe('tickLabels', () => {
  it('rút gọn một chữ số thập phân', () => {
    expect([shortFormat(1050), shortFormat(1100), shortFormat(2_500_000), shortFormat(999)]).toEqual(['1,1K', '1,1K', '2,5m', '999']);
  });

  it('bớt vạch tới khi hết trùng nhãn', () => {
    const r = ticks(1000, 1600, 12);
    expect(r.tries).toEqual([12, 11, 10, 9]);
    expect(r.ticks).toEqual([1000, 1100, 1200, 1300, 1400, 1500, 1600]);
  });

  it('nhãn đầy đủ thì giữ bước nhỏ', () => {
    expect(ticks(1000, 1600, 12, { format: String }).ticks).toHaveLength(13);
  });

  it('rơi về hai đầu khi không bước nào hết trùng', () => {
    const r = ticks(1_000_000, 1_100_000, 6);
    expect(r.ticks).toEqual([1_000_000, 1_100_000]);
    expect(r.tries.at(-1)).toBe(1);
  });

  it('đầu âm không vượt miền, bản gốc thì vượt', () => {
    expect(ticks(-47, -13, 5).ticks.at(-1)).toBe(-20);
    expect(ticks(-47, -13, 5, { legacyNegative: true }).ticks.at(-1)).toBe(-10);
  });

  it('nới miền theo độ lớn từng đầu', () => {
    expect(niceDomain(3.7, 71.2)).toEqual([0, 80]);
    expect(niceDomain(1_000_000, 1_003_000)).toEqual([1_000_000, 1_100_000]);
    expect(niceDomain(5, 5)).toEqual([4, 5]);
  });

  it('decimals áp vào số mũ cho bước lẻ', () => {
    expect(tickStep(0, 70, 5, 1)).toBeCloseTo(12.6);
    expect(tickStep(0, 70, 5, 0)).toBe(20);
  });
});
```
:::

## So với thư viện và chuẩn web

- **d3-scale** `scaleLinear().ticks(count)` dùng cùng họ bước {1, 2, 5} × 10^k với ngưỡng √50, √10, √2; `nice()` nới miền theo bước. `tickFormat(count, "s")` suy độ chính xác của nhãn từ bước để không bao giờ trùng.
- **`Intl.NumberFormat`** với `notation: "compact"` cho "1.1K" trong tiếng Anh và dạng rút gọn tương ứng của từng ngôn ngữ; `maximumSignificantDigits` điều khiển độ chính xác. Đây là cách định dạng rút gọn chuẩn của trình duyệt.
- **Chart.js** có `ticks.autoSkip` bỏ bớt nhãn khi chồng lên nhau về mặt hình học (đo chiều rộng chữ), không xét trùng nội dung.
- **ECharts** chọn số vạch theo `splitNumber` và tự nới miền; theo tôi biết, nó không xử lý riêng nhãn trùng do định dạng.
- Trong series: [#64 vạch trục số và trục thời gian đẹp](/blogs/facebook-nice-axis-ticks), [#9 mẹo calc(… * 9999)](/blogs/facebook-css-9999-trick).

---

Bài này thuộc series **[Học từ mã nguồn Facebook](/series/facebook)** (326 bài, đọc theo thứ tự).

::: spoiler Xem nhanh danh sách bài trong series

*Phần 1*

- [Mở đầu: cách đọc code minify của Facebook](/blogs/learn-from-facebook-source-code)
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
- **#257 Chọn số vạch trục cho nhãn không trùng** (bài này)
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




