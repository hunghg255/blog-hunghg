---
title: 'Học từ Facebook #323: Giới hạn HD, UHD và ngưỡng MOS cho danh sách rendition, khi lọc rỗng thì lấy phần tử cuối'
description: 'getOzPlaybackRestrictions dựng danh sách giới hạn cho trình phát video Oz: HD và UHD tính theo cạnh ngắn của khung hình, cùng ngưỡng trên và ngưỡng dưới của điểm chất lượng MOS. Bài này đọc ba module, chỉ ra UHD nằm sau một cờ mà khi tắt thì không giới hạn gì, cách lùi về phần tử cuối phụ thuộc thứ tự danh sách, video chưa có điểm MOS mà bật ngưỡng dưới thì chỉ còn một rendition, rồi viết lại với tiêu chí lùi rõ ràng.'
date: '2026-12-24T23:30'
series: facebook
seriesOrder: 323
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-rendition-restrictions.png
tags: ['facebook', 'video', 'abr', 'dash', 'quality']
---

Một video trên Facebook có nhiều bản mã hoá (rendition): 360p, 480p, 720p, 1080p, có khi 4K. Bộ chọn bitrate thích ứng (ABR) chọn bản phù hợp với mạng. Nhưng trước khi nó chọn, danh sách đã bị cắt bớt: người dùng chọn "HD" trong menu chất lượng thì các bản dưới 720p phải biến mất; server nói bản 1080p chỉ đẹp hơn bản 720p một chút trên màn hình này thì bản 1440p đắt hơn nữa cũng không đáng tải.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), các "giới hạn phát" của trình phát Oz được dựng trong `getOzPlaybackRestrictions` và cài trong `OzMinimumSmallestDimensionRestriction` cùng `OzMosThresholdRestriction`. Bài [#59](/blogs/facebook-abr-playback-confidence) đã đọc cách tính điểm MOS từ dữ liệu server và cắt bậc đắt; bài này đọc phần giới hạn chạy trước đó.

> [!TIP]
> **Tóm tắt**
> - Yêu cầu "HD" thêm giới hạn cạnh ngắn ≥ 720; "UHD" thêm cạnh ngắn ≥ 2160 nhưng chỉ khi một cờ gatekeeper bật. Cờ tắt thì yêu cầu UHD không thêm giới hạn nào.
> - Cạnh ngắn là `min(width, height)`, nên video dọc 1080×1920 vẫn tính là 1080p.
> - Lọc theo cạnh ngắn ra rỗng thì trả `[danh sách[cuối]]`; đó là bản lớn nhất hay nhỏ nhất tuỳ danh sách xếp tăng hay giảm.
> - Ngưỡng MOS trên: giữ bản có điểm ≤ ngưỡng, cộng đúng một bản có điểm thấp nhất trong số vượt ngưỡng; bản không có điểm được giữ.
> - Ngưỡng MOS dưới: chỉ giữ bản có điểm > ngưỡng, bản không có điểm bị bỏ; không còn gì thì lại lấy phần tử cuối. Video chưa có dữ liệu MOS thì chỉ còn đúng một bản.
> - Điểm MOS đọc từ trường tuỳ chỉnh và được nhớ trong một `Map` khoá bằng object rendition, không bao giờ xoá; đọc hỏng thì không nhớ, lần sau đọc lại.
> - Bản viết lại lùi về bản tốt nhất theo cạnh ngắn rồi bandwidth, coi điểm thiếu giống nhau ở cả hai ngưỡng, và nhớ cả kết quả hỏng bằng `WeakMap`.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/rendition-restrictions" title="Demo Giới hạn HD, UHD và ngưỡng MOS cho danh sách rendition" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/rendition-restrictions" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/renditionFilters.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/renditionFilters.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có năm rendition từ 360p tới 1440p, mỗi bản kèm điểm MOS mẫu (61 tới 94). Bấm 'Yêu cầu UHD' khi nút 'Cờ UHD đang bật' tắt: bản gốc giữ cả năm, bản mới áp yêu cầu HD và có ghi chú vì sao. Tắt 'Có dữ liệu MOS' rồi chọn 'Sàn MOS 70': bản gốc chỉ còn 1440p, bản mới giữ cả năm. Bật lại dữ liệu MOS, chọn 'Sàn MOS 95' (cao hơn mọi điểm): bản gốc lấy phần tử cuối, bản mới lấy bản điểm cao nhất; bật thêm 'Danh sách giảm dần' thì bản gốc đổi sang 360p còn bản mới vẫn là 1440p. 'Chỉ có 360p và 480p' cùng 'Yêu cầu HD' cho thấy cách lùi khi không bản nào đạt 720. 'Video dọc' đổi chiều khung hình mà kết quả không đổi, vì cả hai xét cạnh ngắn. Ô 'Lần parse MOS (gốc / mới)' đếm số lần đọc trường điểm.

## Facebook làm thế nào?

Rút gọn, tên đặt lại:

```js
// getOzPlaybackRestrictions (rút gọn, tên đặt lại)
function buildRestrictions(quality, { mosUpperThreshold: upper, mosLowerThreshold: lower }) {
  const list = [];
  if (quality === 'HD') list.push(new MinShortSide(720));
  if (quality === 'UHD' && gk('…')) list.push(new MinShortSide(2160));
  if (upper > 0 || lower > 0) list.push(new MosThreshold({ upper, lower }));
  return list;
}

// OzMinimumSmallestDimensionRestriction (rút gọn, tên đặt lại)
class MinShortSide {
  apply(reps) {
    if (reps.length === 0) return [];
    const kept = reps.filter((r) => Math.min(r.getWidth(), r.getHeight()) >= this.min);
    return kept.length > 0 ? kept : [reps[reps.length - 1]];
  }
}

// OzMosThresholdRestriction (rút gọn, tên đặt lại)
class MosThreshold {
  mosOf(rep, viewport) {
    let parsed = this.cache.get(rep);
    if (!parsed) {
      const raw = rep.getCustomField('playbackResolutionMos');
      if (raw != null) { parsed = MosUtils.parsePlaybackMos(String(raw)); if (parsed) this.cache.set(rep, parsed); }
    }
    return parsed ? MosUtils.getMosValue(parsed, MosUtils.getQualityLabel(viewport.width, viewport.height)) : null;
  }
  capAbove(reps, vp) {
    let cap = null;
    for (const r of reps) { const m = this.mosOf(r, vp); if (m != null && m > this.upper && (cap == null || m < cap)) cap = m; }
    return cap == null ? reps : reps.filter((r) => { const m = this.mosOf(r, vp); return m == null || m <= this.upper || m === cap; });
  }
  dropBelow(reps, vp) {
    const kept = reps.filter((r) => { const m = this.mosOf(r, vp); return m != null && m > this.lower; });
    return kept.length > 0 ? kept : [reps[reps.length - 1]];
  }
  apply(reps, vp) {
    if (reps.length === 0) return [];
    if (this.upper > 0) reps = this.capAbove(reps, vp);
    if (this.lower > 0) reps = this.dropBelow(reps, vp);
    return reps;
  }
}
```

## Bên trong: cạnh ngắn, hai ngưỡng và phần tử cuối

**Cạnh ngắn thay vì chiều cao.** "720p" quen thuộc là chiều cao của video ngang. Video dọc quay bằng điện thoại có khung 720×1280: chiều cao 1280 nhưng độ nét tương đương 720p. Lấy `min(w, h)` cho cùng một thang đo cho cả hai chiều. Đây là phần đơn giản và đúng của module.

**Cờ UHD.** Khi cờ tắt, `buildRestrictions('UHD')` không thêm giới hạn kích thước, nên người chọn "4K" nhận lại danh sách đầy đủ, ABR có thể chọn 360p. Có thể đây là chủ ý: cờ tắt nghĩa là tính năng UHD không tồn tại với người dùng này, nên menu cũng không hiện mục UHD và nhánh này không chạy. Tôi không thấy được phần menu để kiểm.

**Phần tử cuối.** Hai chỗ lùi về `reps[reps.length - 1]`. Nếu danh sách xếp tăng dần theo chất lượng (như nhiều manifest DASH), đó là bản tốt nhất: yêu cầu HD mà video chỉ có 480p thì phát 480p, hợp lý. Nếu danh sách xếp giảm dần, đó là bản kém nhất. Module không sắp lại, nên đúng sai phụ thuộc nơi gọi; tôi đoán nơi gọi luôn đưa danh sách tăng dần.

**Ngưỡng trên: dừng ở bản "vừa đủ".** `capAbove` hiểu là: điểm MOS trên ngưỡng nghĩa là đã đủ đẹp, nên chỉ giữ một bản vượt ngưỡng, bản rẻ nhất về điểm. Ví dụ ngưỡng 85, điểm 61/72/84/91/94: giữ 61, 72, 84 và 91, bỏ 94. Bản 1440p có điểm 94 chỉ hơn 1080p ba điểm nhưng tốn gần gấp đôi băng thông. Bản không có điểm được giữ vì không biết.

**Ngưỡng dưới: bỏ bản xấu.** `dropBelow` bỏ bản có điểm ≤ ngưỡng, nhưng cũng bỏ bản không có điểm, ngược với `capAbove`. Khi cả video chưa có trường `playbackResolutionMos` (video mới đăng, chưa xử lý xong, hoặc server không gửi), mọi bản đều "không có điểm", `kept` rỗng, và kết quả là một bản duy nhất ở cuối danh sách. ABR không còn gì để chọn: mạng yếu vẫn phải tải bản lớn nhất (nếu danh sách tăng dần).

**Cache.** Kết quả đọc được nhớ trong `Map` khoá bằng object rendition. Object rendition sống theo manifest; khi trình phát chuyển video, manifest cũ bị bỏ nhưng `Map` vẫn giữ tham chiếu tới chúng cho tới khi chính đối tượng giới hạn bị bỏ. Đọc hỏng (`parsed` là null) thì không ghi gì, nên mỗi lần lọc lại đọc lại. Cũng vì kiểm `if (!parsed)` nên giá trị falsy hợp lệ (nếu có) không được dùng từ cache.

## Viết lại

::: spoiler `src/lib/renditionFilters.ts`: bản mô phỏng để so, và các giới hạn với tiêu chí lùi rõ ràng
```ts /**
 * Các "giới hạn phát" áp lên danh sách rendition của video trước khi bộ chọn bitrate làm việc:
 * yêu cầu HD/UHD theo cạnh NGẮN của khung hình, và ngưỡng điểm chất lượng MOS trên/dưới
 * (ý tưởng từ getOzPlaybackRestrictions, OzMinimumSmallestDimensionRestriction và
 * OzMosThresholdRestriction của Facebook). Cách tính MOS từ dữ liệu server nằm ở bài #59.
 *
 * Bản gốc:
 *  - HD là cạnh ngắn ≥ 720, UHD là ≥ 2160 nhưng nằm sau một cờ gatekeeper: cờ tắt thì yêu cầu UHD
 *    trở thành KHÔNG giới hạn gì, chứ không lùi về HD;
 *  - lọc ra rỗng thì trả `[danh sách[cuối]]`: đúng hay sai tuỳ thứ tự danh sách đầu vào;
 *  - ngưỡng trên: giữ rendition có MOS ≤ ngưỡng, cộng một cái có MOS thấp nhất trong số vượt ngưỡng;
 *    rendition không có MOS được giữ;
 *  - ngưỡng dưới: chỉ giữ rendition có MOS > ngưỡng, rendition không có MOS bị bỏ, và nếu không còn
 *    gì thì lại lấy phần tử cuối. Video chưa có dữ liệu MOS mà bật ngưỡng dưới thì chỉ còn đúng một
 *    rendition;
 *  - cache kết quả parse trong một Map khoá bằng object rendition, không bao giờ xoá; parse hỏng
 *    (null) thì không cache, lần sau parse lại.
 * Khác bản gốc: lùi về theo một tiêu chí rõ ràng (cái tốt nhất còn có), xử lý MOS thiếu nhất quán ở
 * cả hai ngưỡng, cache bằng WeakMap và nhớ cả kết quả hỏng.
 */

export interface Rendition {
  id: string;
  width: number;
  height: number;
  bandwidth: number;
  /** Trường tuỳ chỉnh dạng chuỗi như server gửi, ví dụ "87.5". Có thể thiếu hoặc hỏng. */
  mosField?: string;
}

export type Quality = 'HD' | 'UHD' | 'AUTO';

export interface Thresholds {
  mosUpper: number;
  mosLower: number;
}

export interface Restriction {
  name: string;
  apply(list: Rendition[]): Rendition[];
}

export const HD_MIN = 720;
export const UHD_MIN = 2160;

/** Cạnh ngắn: video dọc 1080×1920 vẫn là 1080p. */
export const shortSide = (r: Rendition) => Math.min(r.width, r.height);

// ---------- Bản gốc (phỏng theo) ----------

export class LegacyMosReader {
  parses = 0;
  private cache = new Map<Rendition, number>();
  read(r: Rendition): number | null {
    const hit = this.cache.get(r);
    if (hit) return hit;
    if (r.mosField == null) return null;
    this.parses++;
    const v = Number.parseFloat(r.mosField);
    if (Number.isNaN(v)) return null; // không nhớ lần hỏng
    this.cache.set(r, v);
    return v;
  }
  get cached() {
    return this.cache.size;
  }
}

export function legacyRestrictions(quality: Quality, t: Thresholds, opts: { uhdGate: boolean; reader?: LegacyMosReader }): Restriction[] {
  const reader = opts.reader ?? new LegacyMosReader();
  const out: Restriction[] = [];
  const minSide = (min: number): Restriction => ({
    name: `cạnh ngắn ≥ ${min}`,
    apply(list) {
      if (list.length === 0) return [];
      const kept = list.filter((r) => shortSide(r) >= min);
      return kept.length > 0 ? kept : [list[list.length - 1]];
    },
  });
  if (quality === 'HD') out.push(minSide(HD_MIN));
  if (quality === 'UHD' && opts.uhdGate) out.push(minSide(UHD_MIN));
  if (t.mosUpper > 0 || t.mosLower > 0) {
    out.push({
      name: 'ngưỡng MOS',
      apply(list) {
        if (list.length === 0) return [];
        let cur = list;
        if (t.mosUpper > 0) {
          let cheapestAbove: number | null = null;
          for (const r of cur) {
            const m = reader.read(r);
            if (m != null && m > t.mosUpper && (cheapestAbove == null || cheapestAbove > m)) cheapestAbove = m;
          }
          if (cheapestAbove != null) {
            const cap = cheapestAbove;
            cur = cur.filter((r) => {
              const m = reader.read(r);
              return m == null ? true : m <= t.mosUpper || m === cap;
            });
          }
        }
        if (t.mosLower > 0) {
          const kept: Rendition[] = [];
          for (const r of cur) {
            const m = reader.read(r);
            if (m != null && m > t.mosLower) kept.push(r);
          }
          if (kept.length === 0) kept.push(cur[cur.length - 1]);
          cur = kept;
        }
        return cur;
      },
    });
  }
  return out;
}

// ---------- Bản mới ----------

export class MosReader {
  parses = 0;
  private cache = new WeakMap<Rendition, number | null>();
  read(r: Rendition): number | null {
    if (this.cache.has(r)) return this.cache.get(r) ?? null;
    let v: number | null = null;
    if (r.mosField != null) {
      this.parses++;
      const n = Number(r.mosField.trim());
      v = r.mosField.trim() !== '' && Number.isFinite(n) ? n : null;
    }
    this.cache.set(r, v); // nhớ cả kết quả hỏng
    return v;
  }
}

/** "Tốt hơn" khi lùi về: cạnh ngắn lớn hơn, rồi bandwidth lớn hơn. Không phụ thuộc thứ tự đầu vào. */
const better = (a: Rendition, b: Rendition) => shortSide(a) - shortSide(b) || a.bandwidth - b.bandwidth;
export function best(list: Rendition[]): Rendition {
  return list.reduce((acc, r) => (better(r, acc) > 0 ? r : acc));
}

export function restrictions(
  quality: Quality,
  t: Thresholds,
  opts: { uhdGate: boolean; reader?: MosReader; onNote?: (note: string) => void },
): Restriction[] {
  const reader = opts.reader ?? new MosReader();
  const out: Restriction[] = [];
  const minSide = (min: number): Restriction => ({
    name: `cạnh ngắn ≥ ${min}`,
    apply(list) {
      if (list.length === 0) return [];
      const kept = list.filter((r) => shortSide(r) >= min);
      if (kept.length > 0) return kept;
      opts.onNote?.(`Không có rendition nào đạt cạnh ngắn ${min}, lùi về cái lớn nhất`);
      return [best(list)];
    },
  });
  if (quality === 'HD') out.push(minSide(HD_MIN));
  if (quality === 'UHD') {
    if (opts.uhdGate) out.push(minSide(UHD_MIN));
    else {
      opts.onNote?.('UHD chưa bật cho tài khoản này, áp yêu cầu HD thay vì bỏ trống');
      out.push(minSide(HD_MIN));
    }
  }
  if (t.mosUpper > 0) {
    out.push({
      name: `MOS trần ${t.mosUpper}`,
      apply(list) {
        const above = list.map((r) => reader.read(r)).filter((m): m is number => m != null && m > t.mosUpper);
        if (above.length === 0) return list;
        const cap = Math.min(...above);
        return list.filter((r) => {
          const m = reader.read(r);
          return m == null || m <= t.mosUpper || m === cap;
        });
      },
    });
  }
  if (t.mosLower > 0) {
    out.push({
      name: `MOS sàn ${t.mosLower}`,
      apply(list) {
        if (list.length === 0) return [];
        const known = list.filter((r) => reader.read(r) != null);
        if (known.length === 0) return list; // chưa có dữ liệu thì không có gì để lọc
        const kept = list.filter((r) => {
          const m = reader.read(r);
          return m == null || m > t.mosLower;
        });
        if (kept.some((r) => reader.read(r) != null)) return kept;
        // mọi rendition có điểm đều dưới sàn: giữ cái điểm cao nhất, kèm những cái chưa có điểm
        const top = known.reduce((a, b) => ((reader.read(b) ?? 0) > (reader.read(a) ?? 0) ? b : a));
        opts.onNote?.(`Mọi rendition có MOS đều ≤ ${t.mosLower}, giữ cái điểm cao nhất`);
        return list.filter((r) => r === top || reader.read(r) == null);
      },
    });
  }
  return out;
}

export function applyAll(list: Rendition[], rs: Restriction[]): Rendition[] {
  return rs.reduce((cur, r) => r.apply(cur), list);
}

/** Một bộ rendition mẫu, xếp từ thấp lên cao như nhiều manifest. */
export function sampleLadder(withMos: boolean): Rendition[] {
  const rows: Array<[string, number, number, number, string]> = [
    ['360p', 640, 360, 600, '61'],
    ['480p', 854, 480, 1100, '72'],
    ['720p', 1280, 720, 2500, '84'],
    ['1080p', 1920, 1080, 4500, '91'],
    ['1440p', 2560, 1440, 8000, '94'],
  ];
  return rows.map(([id, width, height, bandwidth, mos]) => ({ id, width, height, bandwidth, mosField: withMos ? mos : undefined }));
}
```
:::

## Đi qua code

**`Rendition`** có kích thước, bandwidth và `mosField` dạng chuỗi như trường tuỳ chỉnh. Điểm ở đây đã là điểm cho màn hình hiện tại; phần nội suy theo độ phân giải hiển thị nằm ở bài #59, bỏ ra để tập trung vào giới hạn.

**`LegacyMosReader` và `legacyRestrictions`** chép bản gốc: `Map` không xoá, không nhớ lần hỏng, `minSide` lùi về phần tử cuối, ngưỡng trên giữ bản không có điểm, ngưỡng dưới bỏ chúng rồi lùi về phần tử cuối. `parses` đếm số lần đọc trường.

**`MosReader`** dùng `WeakMap` (rendition bị bỏ thì mục cache cũng đi theo) và ghi cả `null` khi đọc hỏng. `Number(...)` với kiểm chuỗi rỗng thay cho `parseFloat`, để "87abc" là hỏng chứ không phải 87.

**`best(list)`** so cạnh ngắn rồi bandwidth, không phụ thuộc thứ tự đầu vào.

**`restrictions(quality, t, opts)`**:

- `minSide` lùi về `best(list)` và báo qua `onNote`.
- UHD khi cờ tắt thì áp HD thay vì bỏ trống, kèm ghi chú. Nếu bạn muốn hành vi cũ, đổi một dòng.
- Ngưỡng trên giống bản gốc, viết bằng `filter` và `Math.min`.
- Ngưỡng dưới: chưa có bản nào có điểm thì trả nguyên danh sách. Có điểm thì bỏ bản ≤ ngưỡng, giữ bản không có điểm. Nếu mọi bản có điểm đều ≤ ngưỡng, giữ bản điểm cao nhất cùng các bản không có điểm.

**`applyAll`** chạy các giới hạn nối tiếp, như trình phát gọi từng `applyRestriction`.

## Tại sao không làm cách khác?

**Sắp danh sách trước khi lọc.** Nếu đầu hàm sắp tăng dần thì `reps[reps.length - 1]` luôn là bản lớn nhất và bản gốc đúng. Một dòng `sort` là sửa nhỏ nhất. Chọn tiêu chí bằng hàm so riêng thì rõ hơn khi đọc: "lùi về bản lớn nhất" nằm ngay trong code.

**Lùi về bản lớn nhất có đúng không?** Yêu cầu HD mà không có bản HD, phát bản gần HD nhất là hợp lý. Với ngưỡng dưới, giữ bản điểm cao nhất là hợp lý. Nhưng với video dọc dài và mạng yếu, ép một bản lớn có thể gây giật; một số trình phát chọn bỏ qua giới hạn hoàn toàn khi không thoả được, để ABR quyết định.

**Coi bản thiếu điểm là "xấu".** Bản gốc làm vậy ở ngưỡng dưới, có thể vì muốn chắc chất lượng: không biết điểm thì không mạo hiểm. Nhưng khi không bản nào có điểm, quy tắc này không còn lọc gì mà chỉ phá ABR.

**Gộp hai ngưỡng thành một khoảng.** Ngưỡng dưới và trên là hai câu hỏi khác nhau (tối thiểu chấp nhận được, tối đa đáng tiền) và được bật riêng qua cấu hình, nên tách là hợp lý.

## Edge case và cạm bẫy

- **Thứ tự giới hạn.** Kích thước chạy trước MOS. Nếu giới hạn kích thước đã lùi về một bản duy nhất, ngưỡng MOS sau đó chỉ còn một bản để xét.
- **Điểm MOS phụ thuộc màn hình.** Cùng một bản có điểm khác nhau khi xem nhỏ trong feed và khi phóng to. Cache theo rendition ở bản gốc nhớ dữ liệu đã đọc, còn điểm tính lại theo kích thước mỗi lần; bản viết lại đơn giản hoá thành một điểm cố định.
- **Danh sách rỗng.** Cả hai bản trả rỗng. Trình phát phải tự xử lý trường hợp không có rendition nào.
- **Điểm bằng nhau.** Ngưỡng trên giữ mọi bản có điểm bằng `cap`, có thể nhiều hơn một.
- **Bandwidth không phải chất lượng.** `best` dùng bandwidth để phân định khi cạnh ngắn bằng nhau; hai codec khác nhau (H.264 và AV1) có bandwidth rất khác cho cùng chất lượng.

## Dùng trong dự án

```ts
import { applyAll, restrictions, type Rendition } from './lib/renditionFilters';

function candidates(all: Rendition[], userQuality: 'AUTO' | 'HD' | 'UHD', cfg: { mosUpper: number; mosLower: number }) {
  const rs = restrictions(userQuality, cfg, {
    uhdGate: features.uhd,
    onNote: (note) => debugLog.push(note),
  });
  return applyAll(all, rs);
}

abr.setCandidates(candidates(manifest.videoRenditions, menu.quality, remoteConfig.mos));
```

`features`, `debugLog`, `abr`, `manifest`, `menu` và `remoteConfig` là của dự án. Chuyển `mosField` của bạn sang điểm theo màn hình hiện tại trước khi gọi, như bài #59.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { LegacyMosReader, MosReader, applyAll, legacyRestrictions, restrictions, sampleLadder } from './renditionFilters';

const ids = (list: { id: string }[]) => list.map((r) => r.id);
const off = { mosUpper: 0, mosLower: 0 };

describe('renditionFilters', () => {
  it('không có điểm MOS mà bật sàn: bản gốc chỉ còn một bản', () => {
    const lad = sampleLadder(false);
    expect(ids(applyAll(lad, legacyRestrictions('AUTO', { mosUpper: 0, mosLower: 70 }, { uhdGate: true })))).toEqual(['1440p']);
    expect(applyAll(lad, restrictions('AUTO', { mosUpper: 0, mosLower: 70 }, { uhdGate: true })).length).toBe(5);
  });

  it('lùi về phần tử cuối phụ thuộc thứ tự, bản mới thì không', () => {
    const desc = sampleLadder(true).slice(0, 2).reverse(); // 480p, 360p
    expect(ids(applyAll(desc, legacyRestrictions('HD', off, { uhdGate: true })))).toEqual(['360p']);
    expect(ids(applyAll(desc, restrictions('HD', off, { uhdGate: true })))).toEqual(['480p']);
  });

  it('cờ UHD tắt: bản gốc không giới hạn, bản mới áp HD', () => {
    const lad = sampleLadder(true);
    expect(applyAll(lad, legacyRestrictions('UHD', off, { uhdGate: false })).length).toBe(5);
    expect(ids(applyAll(lad, restrictions('UHD', off, { uhdGate: false })))).toEqual(['720p', '1080p', '1440p']);
  });

  it('trần MOS giữ một bản vượt ngưỡng có điểm thấp nhất', () => {
    const lad = sampleLadder(true);
    const t = { mosUpper: 85, mosLower: 0 };
    expect(ids(applyAll(lad, restrictions('AUTO', t, { uhdGate: true })))).toEqual(['360p', '480p', '720p', '1080p']);
    expect(ids(applyAll(lad, legacyRestrictions('AUTO', t, { uhdGate: true })))).toEqual(['360p', '480p', '720p', '1080p']);
  });

  it('video dọc tính theo cạnh ngắn', () => {
    const portrait = sampleLadder(true).map((r) => ({ ...r, width: r.height, height: r.width }));
    expect(ids(applyAll(portrait, restrictions('HD', off, { uhdGate: true })))).toEqual(['720p', '1080p', '1440p']);
  });

  it('lọc lại lần hai: bản gốc đọc lại trường hỏng, bản mới thì không', () => {
    const broken = sampleLadder(true).map((r) => ({ ...r, mosField: 'x' }));
    const t = { mosUpper: 85, mosLower: 0 };
    const oldReader = new LegacyMosReader();
    const newReader = new MosReader();
    const oldRs = legacyRestrictions('AUTO', t, { uhdGate: true, reader: oldReader });
    const newRs = restrictions('AUTO', t, { uhdGate: true, reader: newReader });
    for (let i = 0; i < 2; i++) {
      applyAll(broken, oldRs);
      applyAll(broken, newRs);
    }
    expect(oldReader.parses).toBe(10);
    expect(newReader.parses).toBe(5);
  });
});
```
:::

## So với thư viện và chuẩn web

- **hls.js** có `capLevelToPlayerSize` để bỏ các bậc lớn hơn khung hiển thị, cùng `minAutoBitrate`; danh sách bậc được sắp tăng dần trước khi dùng.
- **Shaka Player** có `abr.restrictions` với `minWidth`, `maxHeight`, `minBandwidth`...; khi không bậc nào thoả, theo tôi biết nó phát sự kiện lỗi `RESTRICTIONS_CANNOT_BE_MET` thay vì tự lùi.
- **dash.js** có `limitBitrateByPortal` và các giới hạn bitrate tối thiểu, tối đa theo loại media.
- **VMAF** của Netflix là một thước đo chất lượng cảm nhận được dùng rộng rãi để chấm điểm từng bậc, cùng ý tưởng với điểm MOS trong manifest của Facebook.
- Trong series: [Chọn bitrate theo độ tự tin phát và điểm MOS](/blogs/facebook-abr-playback-confidence), [Điều khiển toàn màn hình cho trình phát video](/blogs/facebook-fullscreen-controller), [Tua lại lịch sử gỡ lỗi của trình phát video](/blogs/facebook-debug-history-time-travel).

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
- **#323 Giới hạn HD, UHD và ngưỡng MOS** (bài này)
- [#324 Kiểm link, email và số trong form bán hàng](/blogs/facebook-commerce-string-checks)
- [#325 Nút B sáng hay tắt và kiểu chờ](/blogs/facebook-current-inline-style)

:::

Code + demo: [`examples/facebook-patterns`](https://github.com/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns) · [Mở trên StackBlitz](https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns)




