---
title: 'Học từ Facebook #254: Tua lại lịch sử gỡ lỗi của trình phát video, mỗi thuộc tính một cách ghi'
description: 'Khi video kẹt, người gỡ lỗi muốn biết trạng thái trình phát ở từng bước trước đó. Chụp toàn bộ trạng thái ở mỗi sự kiện thì tốn bộ nhớ, còn chỉ giữ nhật ký thì phải tự dựng lại trong đầu. VideoDebugHistory của Facebook giao mỗi thuộc tính cho một "track" biết cách ghi và cách lùi: giữ đủ, chỉ giữ khi đổi, theo khoá, hoặc chỉ giữ phần đuôi mới của danh sách. Bài này đọc bốn loại track, hai chỗ lệch một bước, và viết lại có test.'
date: '2026-12-17T16:00'
series: facebook
seriesOrder: 254
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-debug-history-time-travel.png
tags: ['facebook', 'debugging', 'video', 'state', 'devtools']
---

Một video phát được 3 giây thì kẹt, 2 giây sau chạy tiếp, rồi tới giây thứ 6 thì báo lỗi. Người gỡ lỗi mở bảng debug và thấy trạng thái **hiện tại**: đang lỗi, bộ đệm có 2 đoạn, vị trí 6 giây. Câu hỏi thật thì khác: lúc kẹt ở giây thứ 3, bộ đệm có gì, đoạn nào đang tải, đoạn nào hỏng?

Có hai cách quen thuộc. Ghi nhật ký sự kiện thì rẻ, nhưng muốn biết trạng thái ở bước 7 thì phải đọc 7 dòng và tự cộng trong đầu. Chụp toàn bộ trạng thái ở mỗi sự kiện thì tra cứu dễ, nhưng trạng thái của trình phát video gồm cả danh sách đoạn đã tải của từng luồng, chụp vài trăm lần là thành vài trăm bản sao của những mảng gần như giống nhau.

Trong [facebook-codebase](https://github.com/hunghg255/codebase/tree/main/facebook-codebase), `VideoDebugHistory` chọn đường giữa: mỗi thuộc tính có một đối tượng riêng (họ gọi là reconstructor) biết **ghi gì** khi có sự kiện, và **dựng lại thế nào** khi lùi hoặc tiến một bước.

> [!TIP]
> **Tóm tắt**
> - `record(event, props)` thêm một bước. Với mỗi thuộc tính, nếu sự kiện mang giá trị thì track ghi theo kiểu "sự kiện", không thì ghi theo giá trị hiện tại của props.
> - Bốn kiểu track: **identity** giữ giá trị ở mọi bước; **sparse** chỉ giữ khi giá trị khác lần trước; **theo khoá** giữ cặp (mã đoạn, trạng thái) và lùi bằng `lastIndexOf` cùng mã; **danh sách chỉ thêm cuối** chỉ giữ phần đuôi mới, lùi bằng `splice` cắt đuôi, tiến bằng `push` nối lại.
> - `freezeProps()` chụp trạng thái sống một lần làm điểm xuất phát; `prev()`, `next()` đi từng bước; `goto(giây)` lùi hoặc tiến tới khi vị trí phát khớp.
> - Con trỏ bắt đầu ở `history.length`, một bước sau bước cuối: lần lùi đầu không đổi gì, và tiến lại tới đó thì track identity đọc ô trống rồi trả về giá trị mặc định.
> - Track sparse không về giá trị mặc định khi lùi tới trước lần ghi đầu tiên của nó.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/debug-history" title="Demo tua lại lịch sử gỡ lỗi" loading="lazy" style="height: 640px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/debug-history" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/debugHistory.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/debugHistory.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Demo có một trình phát giả đã ghi sẵn 14 sự kiện: tải manifest, tải và xong từng đoạn, phát, nghẽn, lỗi đoạn v2, thử lại. Bấm "Lùi một bước" vài lần: ô "Trạng thái", "Vị trí", "Số lần nghẽn", dòng "Đoạn" và "Bộ đệm" đổi theo bước đang xem, dòng cuối tô đậm sự kiện hiện tại. "Nhảy tới 3 s" lùi tới khi vị trí phát không còn lớn hơn 3 rồi tiến một bước nếu cần. "Về hiện tại" chụp lại trạng thái sống. Ô "Giá trị đã lưu" so số giá trị các track giữ với số giá trị nếu chụp mọi thuộc tính ở mọi bước. Bấm "Bật lỗi gốc" rồi lùi về trước sự kiện "nghẽn": số lần nghẽn vẫn là 1, vì track sparse không có giá trị nào trước đó để quay về.

## Facebook làm thế nào?

Lớp chính giữ một mảng tên sự kiện và một bảng track, mỗi track gắn với một thuộc tính:

```js
// VideoDebugHistory constructor (rút gọn, tên đặt lại)
this.history = [];
this.offset = Infinity;
this.tracks = {
  lastError:        new IdentityHistory('lastError', this),
  stallTime:        new SparseHistory('stallTime', this, 0),
  playerState:      new IdentityHistory('playerState', this, 'loading'),
  playbackPosition: new IdentityHistory('playbackPosition', this, 0),
  segmentStates:    new SegmentStatesHistory('segmentStates', this),
  segmentArrays:    new SegmentArraysHistory('segmentArrays', this),
  getSourceBufferHealth: new SourceBufferHealthHistory('getSourceBufferHealth', this),
  // ... vài track sparse khác cho số lần hỏi manifest, sự kiện log cuối
};
```

Ghi một bước: đẩy tên sự kiện vào mảng, rồi cho từng track ghi. Sự kiện có mang giá trị cho thuộc tính đó thì gọi `recordEvent`, không thì lấy giá trị từ props hiện tại qua `recordProperty`:

```js
// VideoDebugHistory.record (rút gọn)
record(event, props, name) {
  const i = this.history.length;
  this.history.push(name);
  for (const key in this.tracks) {
    const t = this.tracks[key];
    if (event[key] !== undefined && 'recordEvent' in t) t.recordEvent(i, event[key], props);
    else if (props[key] !== undefined && 'recordProperty' in t) t.recordProperty(i, props[key], props);
  }
}
```

Lùi một bước gọi `previous(from, to)` của mọi track, tiến một bước gọi `next(i)`:

```js
// VideoDebugHistory.prev / next (rút gọn)
prev() {
  const from = Math.min(this.offset, this.history.length), to = from - 1;
  if (to < 0) return -Infinity;
  for (const key in this.tracks) this.tracks[key].previous(from, to);
  return (this.offset = to);
}
next() {
  const i = Math.min(this.offset, this.history.length) + 1;
  if (i > this.history.length) return Infinity;
  for (const key in this.tracks) this.tracks[key].next(i);
  return (this.offset = i);
}
```

Track sparse chỉ ghi khi giá trị khác lần trước, và khi lùi thì tìm chỉ số đã ghi lớn nhất không vượt bước đích. Nó lưu vào một object có khoá là số, dựa vào việc `for...in` duyệt khoá số nguyên theo thứ tự tăng:

```js
// VDOSparseHistory (rút gọn)
recordEvent = (i, v) => { if (this.mostRecent !== v) { this.history[i] = v; this.mostRecent = v; } };
previous(from, to) {
  let found = -1;
  for (const k in this.history) { if (Number(k) > to) break; found = Number(k); }
  if (found >= 0) this.replace(this.history[found]);
}
next(i) { if (i in this.history) this.replace(this.history[i]); }
```

Track cho danh sách đoạn đã tải là phần đáng xem nhất. Mỗi luồng (video, âm thanh) có một mảng đoạn, đoạn mới luôn thêm vào cuối. Track nhớ thời điểm kết thúc của đoạn cuối mỗi luồng ở lần ghi trước, và lần này chỉ giữ các đoạn sau mốc đó:

```js
// VDOSegmentArraysHistory (rút gọn)
computeDiff(arrays) {
  let diff = arrays;
  if (this.lastEndTimes) diff = arrays.map((list, n) => {
    const end = this.lastEndTimes[n];
    if (end == null) return list;
    let d = list.length;
    while (--d >= 0) if (list[d].endTime <= end) { d++; break; }
    return list.slice(d);
  });
  this.lastEndTimes = arrays.map(l => l[l.length - 1]).filter(Boolean).map(s => s.endTime);
  return diff;
}
previous(from) {
  const diff = this.diffs[from]; if (!diff) return;
  const cur = this.get();
  for (let n = 0; n < diff.length; n++) {
    const k = diff[n].length; if (!k) continue;
    diff[n] = cur[n].splice(cur[n].length - k, k);
  }
}
next(i) { const diff = this.diffs[i]; if (diff) diff.forEach((tail, n) => this.get()[n].push(...tail)); }
```

Track trạng thái từng đoạn ghi cặp `[mã đoạn, trạng thái]`. Lùi bước `from` thì lấy mã đoạn của bước đó, tìm lần gần nhất trước đó có cùng mã bằng `lastIndexOf`, không có thì đặt về 0.

## Bên trong: mỗi kiểu dữ liệu một chiến lược

Đặt bốn track cạnh nhau thì thấy chúng là bốn câu trả lời cho cùng một câu hỏi: "cần nhớ gì để lùi được một bước?"

| Kiểu track | Ghi gì mỗi bước | Lùi bằng cách | Hợp với |
| --- | --- | --- | --- |
| identity | toàn bộ giá trị | đọc giá trị ở bước đích | giá trị nhỏ, đổi gần như mỗi bước (vị trí, trạng thái) |
| sparse | giá trị khi khác lần trước | tìm lần đổi gần nhất trước bước đích | đổi thưa (số lần nghẽn, lỗi cuối) |
| theo khoá | (khoá, trạng thái) của bước đó | `lastIndexOf` cùng khoá | tập lớn, mỗi bước chỉ đổi một phần tử |
| chỉ thêm cuối | phần đuôi mới | cắt đúng số phần tử vừa thêm | nhật ký, danh sách đoạn đã tải |

Điểm chung là **trạng thái hiện tại được sửa tại chỗ**. Lớp chính giữ một object `frozenProps`, mỗi track chỉ chạm vào thuộc tính của mình qua `replace(key, value)` hoặc `update(key, subKey, value)`. Không có bản sao nào của toàn bộ trạng thái ngoài bản chụp lúc `freezeProps()`, và bản chụp đó là bản sao nông từng thuộc tính (mảng thì `slice()`, object thì `Object.assign({}, …)`).

Track bộ đệm (`SourceBufferHealthHistory`) kế thừa sparse nhưng thay phép so "có khác không": thay vì so tham chiếu, nó so số luồng, số đoạn của từng luồng và thời điểm kết thúc của đoạn cuối. Danh sách được gọi lại mỗi bước (giá trị là một hàm), so rẻ, và chỉ khi khác mới sao chép sâu. Nó cũng tăng một biến `window.updates` mỗi lần ghi, dấu vết còn sót của lúc đo xem track này ghi bao nhiêu lần.

## Viết lại

Bản viết lại giữ bốn kiểu track, gom chúng sau một interface chung, và sửa hai chỗ lệch: con trỏ bắt đầu ở bước cuối thật thay vì một bước ảo phía sau, và track sparse về giá trị mặc định khi lùi qua lần ghi đầu.

::: spoiler `src/lib/debugHistory.ts`: bốn kiểu track, lùi, tiến, nhảy theo vị trí
```ts /**
 * Lịch sử gỡ lỗi "tua lại được": ghi từng sự kiện của một đối tượng có trạng thái (trình phát video,
 * form, kết nối...), rồi lùi hoặc tiến từng bước để xem trạng thái lúc đó, không cần chụp toàn bộ
 * trạng thái ở mỗi bước.
 *
 * - Mỗi thuộc tính có một "track" riêng biết cách ghi và cách dựng lại:
 *   - `identity`: lưu giá trị ở mọi bước. Đơn giản, tốn bộ nhớ nhất, hợp với giá trị nhỏ đổi liên tục.
 *   - `sparse`: chỉ lưu khi giá trị khác lần trước. Lùi thì tìm lần đổi gần nhất ở trước bước đích.
 *   - `keyed`: mỗi sự kiện đổi trạng thái của một khoá (ví dụ một đoạn video: đang tải, đã tải).
 *     Lùi thì tìm lần trước đó cùng khoá; không có thì về giá trị mặc định.
 *   - `appendLog`: danh sách chỉ thêm vào cuối. Chỉ lưu phần đuôi mới so với lần trước; lùi thì cắt
 *     phần đuôi đó đi, tiến thì nối lại.
 * - `freeze()` chụp trạng thái hiện tại một lần làm điểm xuất phát; `prev()`, `next()` đi từng bước,
 *   `goto(pos)` đi tới khi thuộc tính vị trí khớp `pos`.
 * - Con trỏ `offset` là chỉ số bước đang xem: trạng thái sau khi áp các bước 0..offset. `freeze()` đặt
 *   nó ở bước cuối. Bản gốc đặt con trỏ ở `length` (một bước "ảo" sau bước cuối), nên lần lùi đầu tiên
 *   không đổi gì, và tiến lại tới `length` thì các track identity đọc ô trống, trả về giá trị mặc định.
 *   Bản này dừng `next()` ở bước cuối.
 * - Bản gốc của track sparse không về giá trị đầu khi lùi tới trước lần đổi đầu tiên, mà giữ giá
 *   trị đang hiện. `sparse(init, { legacy: true })` giữ hành vi đó để so sánh.
 *
 * Ý tưởng từ VideoDebugHistory và các lớp VDO*History của Facebook. Đây là bản viết lại.
 */

export type State = Record<string, unknown>;

export interface Track {
  /** Ghi giá trị của bước `i` (gọi ở mọi bước mà giá trị có mặt). */
  record(i: number, value: unknown): void;
  /** Hoàn tác bước `from` để về bước `to = from - 1`. */
  prev(state: State, key: string, from: number, to: number): void;
  /** Áp lại bước `i`. */
  next(state: State, key: string, i: number): void;
  /** Số giá trị đang lưu, để so bộ nhớ với chụp toàn bộ. */
  stored(): number;
}

export function identity(init: unknown): Track {
  const h: unknown[] = [];
  const safe = (v: unknown) => (v === undefined ? init : v);
  return {
    record: (i, v) => void (h[i] = safe(v)),
    prev: (s, k, _from, to) => void (s[k] = safe(h[to])),
    next: (s, k, i) => void (s[k] = safe(h[i])),
    stored: () => h.filter((v) => v !== undefined).length,
  };
}

export function sparse(init: unknown, opts: { legacy?: boolean } = {}): Track {
  const steps: number[] = [];
  const values: unknown[] = [];
  let last: unknown = undefined;
  let any = false;
  return {
    record(i, v) {
      if (any && Object.is(v, last)) return;
      any = true;
      last = v;
      steps.push(i);
      values.push(v);
    },
    prev(s, k, _from, to) {
      let j = -1;
      for (let n = 0; n < steps.length && steps[n] <= to; n++) j = n;
      if (j >= 0) s[k] = values[j];
      else if (!opts.legacy) s[k] = init;
    },
    next(s, k, i) {
      const n = steps.indexOf(i);
      if (n >= 0) s[k] = values[n];
    },
    stored: () => values.length,
  };
}

/** Giá trị là cặp [khoá, trạng thái]; state[k] là object khoá → trạng thái. */
export function keyed(init: unknown): Track {
  const ids: (string | undefined)[] = [];
  const vals: unknown[] = [];
  const bag = (s: State, k: string) => ((s[k] ??= {}) as Record<string, unknown>);
  return {
    record(i, v) {
      const [id, val] = v as [string, unknown];
      ids[i] = id;
      vals[i] = val;
    },
    prev(s, k, from, to) {
      const id = ids[from];
      if (id === undefined) return;
      const j = to < 0 ? -1 : ids.lastIndexOf(id, to);
      bag(s, k)[id] = j === -1 ? init : vals[j];
    },
    next(s, k, i) {
      const id = ids[i];
      if (id !== undefined) bag(s, k)[id] = vals[i];
    },
    stored: () => ids.filter((x) => x !== undefined).length,
  };
}

/** Giá trị là danh sách các mảng chỉ thêm cuối (mỗi luồng một mảng). Chỉ lưu phần đuôi mới. */
export function appendLog(): Track {
  const diffs: unknown[][][] = [];
  let lens: number[] = [];
  return {
    record(i, v) {
      const lists = v as unknown[][];
      diffs[i] = lists.map((l, n) => l.slice(lens[n] ?? 0));
      lens = lists.map((l) => l.length);
    },
    prev(s, k, from) {
      const d = diffs[from];
      const cur = s[k] as unknown[][] | undefined;
      if (!d || !cur) return;
      d.forEach((tail, n) => {
        if (tail.length) cur[n].splice(cur[n].length - tail.length, tail.length);
      });
    },
    next(s, k, i) {
      const d = diffs[i];
      const cur = (s[k] ??= []) as unknown[][];
      d?.forEach((tail, n) => (cur[n] ??= []).push(...tail));
    },
    stored: () => diffs.reduce((a, d) => a + (d ? d.reduce((b, t) => b + t.length, 0) : 0), 0),
  };
}

const clone = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(clone) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) : v;

export class DebugHistory {
  readonly events: string[] = [];
  readonly tracks: Record<string, Track>;
  private snapshot: () => State;
  private posKey: string;
  state: State = {};
  offset = -1;

  constructor(opts: { tracks: Record<string, Track>; snapshot: () => State; positionKey?: string }) {
    this.tracks = opts.tracks;
    this.snapshot = opts.snapshot;
    this.posKey = opts.positionKey ?? 'position';
  }

  /** Ghi một bước: tên sự kiện và trạng thái hiện tại (chỉ các khoá có track mới được ghi). */
  record(event: string, values: State) {
    const i = this.events.length;
    this.events.push(event);
    for (const k in this.tracks) if (values[k] !== undefined) this.tracks[k].record(i, values[k]);
  }

  /** Chụp trạng thái sống một lần (bản sao sâu) và đặt con trỏ ở cuối lịch sử. */
  freeze() {
    this.offset = this.events.length - 1;
    this.state = clone(this.snapshot()) as State;
    return this.offset;
  }

  get length() {
    return this.events.length;
  }

  get eventName() {
    return this.events[this.offset];
  }

  prev(): number {
    const from = Math.min(this.offset, this.events.length - 1);
    const to = from - 1;
    if (to < 0) return -Infinity;
    for (const k in this.tracks) this.tracks[k].prev(this.state, k, from, to);
    return (this.offset = to);
  }

  next(): number {
    const i = Math.min(this.offset, this.events.length - 1) + 1;
    if (i >= this.events.length) return Infinity;
    for (const k in this.tracks) this.tracks[k].next(this.state, k, i);
    return (this.offset = i);
  }

  /** Lùi hoặc tiến tới khi vị trí khớp `pos`, kẹp vị trí hiển thị trong [0, vị trí cuối]. */
  goto(pos: number, lastPos: number): number {
    let r = 0;
    const cur = () => Number(this.state[this.posKey] ?? 0);
    while (cur() > pos && Number.isFinite(r)) r = this.prev();
    while (cur() < pos && Number.isFinite(r)) r = this.next();
    this.state[this.posKey] = Math.max(0, Math.min(pos, lastPos));
    return pos > lastPos ? Infinity : r;
  }

  /** Số giá trị đã lưu so với chụp toàn bộ mọi khoá ở mọi bước. */
  cost() {
    const tracked = Object.values(this.tracks).reduce((a, t) => a + t.stored(), 0);
    return { tracked, naive: this.events.length * Object.keys(this.tracks).length };
  }
}
```
:::

## Đi qua code

**`Track`** có bốn hàm: `record(i, value)`, `prev(state, key, from, to)`, `next(state, key, i)`, và `stored()` để đếm số giá trị đang giữ. Track không giữ tham chiếu tới lớp cha như bản gốc; lớp cha truyền object trạng thái và tên khoá vào mỗi lần gọi. Như vậy một track dùng được cho bất kỳ khoá nào và test riêng được.

**`identity(init)`** là mảng thưa: `h[i] = v`. Lùi hay tiến đều chỉ đọc `h[to]` hoặc `h[i]`, ô trống thì trả `init`.

**`sparse(init, { legacy })`** giữ hai mảng song song `steps` và `values` thay cho object khoá số. Duyệt `steps` tăng dần là chắc chắn, không phụ thuộc thứ tự khoá của `for...in`. Không tìm thấy bước nào không vượt đích thì gán `init`; `legacy: true` bỏ qua phép gán đó như bản gốc.

**`keyed(init)`** giữ `ids[i]` và `vals[i]`. Trạng thái là object `khoá → giá trị` nằm ở `state[key]`. So sánh `id === undefined` thay cho kiểm tra truthy của bản gốc, để khoá `0` hay chuỗi rỗng không bị bỏ qua.

**`appendLog()`** không dùng thời điểm kết thúc như bản gốc mà dùng **độ dài** của từng danh sách ở lần ghi trước. Hai cách tương đương khi danh sách thật sự chỉ thêm cuối; cách độ dài không cần phần tử có trường `endTime`. Cái giá là nếu danh sách bị xoá bớt phần đầu (trình phát dọn bộ đệm cũ), phép cắt theo độ dài sai còn phép so `endTime` của bản gốc vẫn đúng. Nếu dữ liệu của bạn có kiểu dọn như vậy, giữ cách của bản gốc.

**`DebugHistory`** có `record`, `freeze`, `prev`, `next`, `goto` và `cost`. `freeze()` sao chép sâu trạng thái sống (bản gốc chỉ sao nông từng thuộc tính, đủ cho họ vì track sửa thuộc tính cấp một và mảng cấp hai bằng `splice`/`push` trên bản sao). `offset` là chỉ số bước đang xem, tức trạng thái sau khi áp các bước `0..offset`. `next()` dừng ở bước cuối.

**`goto(pos, lastPos)`** giữ đúng logic gốc: lùi khi vị trí lớn hơn đích, tiến khi nhỏ hơn, rồi ghi đè ô vị trí bằng `pos` đã kẹp trong `[0, lastPos]`. Kết quả là trạng thái của bước đầu tiên có vị trí không nhỏ hơn đích, với vị trí hiển thị đúng con số người dùng chọn.

## Tại sao không làm cách khác?

- **Chụp toàn bộ mỗi bước (snapshot).** Đơn giản nhất và lùi O(1). Với trạng thái nhỏ thì đây là lựa chọn đúng. Trình phát video có danh sách đoạn theo luồng, mỗi phút thêm vài chục đoạn; chụp mỗi sự kiện là nhân danh sách đó lên hàng trăm lần.
- **Chỉ lưu sự kiện và chạy lại từ đầu (event sourcing).** Bộ nhớ ít nhất, nhưng cần một hàm reducer thuần cho toàn bộ trình phát. Trình phát thật không viết như reducer, nó là một đống object có trạng thái. Track của Facebook ghi **kết quả** của mỗi sự kiện chứ không ghi lệnh, nên không cần chạy lại logic trình phát.
- **Immer hay cấu trúc dữ liệu bất biến.** Chia sẻ cấu trúc giữa các bản chụp cho bộ nhớ gần bằng diff, nhưng đòi cả trình phát phải cập nhật trạng thái theo kiểu bất biến. Ở đây code trình phát giữ nguyên, chỉ cần gọi `record` với props hiện tại.
- **Một chiến lược chung (diff JSON giữa hai bước).** Tổng quát, nhưng phải duyệt toàn bộ cây để tìm khác biệt mỗi bước, và diff của mảng bị chèn giữa thì khó. Biết trước "danh sách này chỉ thêm cuối" cho phép diff bằng một phép `slice`.

## Edge case và cạm bẫy

- **Con trỏ ảo sau bước cuối.** Bản gốc đặt `offset = history.length` khi chụp. Lần lùi đầu gọi `previous(length, length - 1)`: track identity đọc giá trị của bước cuối, thường trùng trạng thái sống, nên màn hình không đổi. Tệ hơn, từ bước `length - 1` bấm tiến thì `next(length)` chạy (điều kiện dừng là `i > length`), track identity đọc `history[length]` trống và trả giá trị mặc định: trạng thái trình phát nhảy về `loading`, vị trí về 0. Tôi đoán người dùng bảng debug ít khi tiến tới sát hiện tại nên chưa ai thấy.
- **Sparse trước lần ghi đầu.** Thuộc tính chỉ xuất hiện từ bước 6 (lần nghẽn đầu), lùi về bước 5 thì track sparse không tìm thấy khoá nào và không làm gì, giá trị đang hiện (1) ở lại. Bản viết lại gán giá trị mặc định.
- **Khoá falsy.** Track theo khoá bản gốc bỏ qua bước có mã đoạn là `0` hoặc `''`. Mã đoạn của họ là chuỗi nên chắc không gặp, nhưng dùng lại cho dữ liệu khác thì gặp.
- **Thứ tự `for...in`.** Object khoá số được duyệt tăng dần theo đặc tả, nhưng chỉ với khoá là chỉ số mảng hợp lệ (dưới 2³² − 1). Lịch sử dài hơn chừng đó thì không ai giữ trong bộ nhớ, nhưng hai mảng song song vẫn rõ ý hơn.
- **Diff dùng chung mảng.** Bản gốc gán lại `diff[n] = cur[n].splice(…)` khi lùi, và khi tiến thì `push(...diff[n])` vào mảng sống. Mảng diff và các phần tử bên trong được chia sẻ giữa lịch sử và trạng thái đang xem; ai đó sửa một đoạn trong bảng debug là sửa luôn lịch sử. Bản viết lại cũng chia sẻ phần tử (để rẻ), nên đừng sửa phần tử trong trạng thái đang xem.
- **Ghi giá trị là hàm.** Track bộ đệm nhận một hàm và gọi nó lúc ghi. `freezeProps` cũng gọi hàm một lần và thay bằng hàm trả hằng. Mẹo này cho phép props sống giữ getter đắt tiền mà lịch sử chỉ tính khi cần.

## Dùng trong dự án

Bảng debug cho một kết nối WebSocket: trạng thái (identity), số lần nối lại (sparse), từng kênh đã đăng ký (theo khoá), và nhật ký tin nhận (chỉ thêm cuối).

```ts
import { DebugHistory, appendLog, identity, keyed, sparse } from './debugHistory';

const live = { status: 'connecting', reconnects: 0, channels: {} as Record<string, string>, inbox: [[]] as string[][] };
const history = new DebugHistory({
  tracks: { status: identity('connecting'), reconnects: sparse(0), channels: keyed('none'), inbox: appendLog() },
  snapshot: () => live,
});

socket.on('event', (name, change) => {
  apply(live, change);
  history.record(name, { ...live, channels: change.channel, inbox: live.inbox.map((l) => l.slice()) });
});

// Trong bảng debug:
history.freeze();
history.prev(); // xem trạng thái một bước trước
```

Hai điều cần nhớ: track theo khoá nhận **sự kiện** (cặp khoá và trạng thái của bước đó), không nhận cả object; và `appendLog` cần một bản sao nông của danh sách lúc ghi, vì nó so độ dài với lần trước.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)
```ts
import { describe, expect, it } from 'vitest';
import { DebugHistory, appendLog, identity, keyed, sparse } from './debugHistory';

function setup(legacy = false) {
  const live: any = { state: 'stalled', stalls: 1, seg: { a: 'done' }, buf: [[1, 2]] };
  const h = new DebugHistory({
    tracks: { state: identity('loading'), stalls: sparse(0, { legacy }), seg: keyed('none'), buf: appendLog() },
    snapshot: () => live,
  });
  h.record('load', { state: 'loading', buf: [[]] });
  h.record('seg a', { state: 'loading', seg: ['a', 'loading'], buf: [[]] });
  h.record('play', { state: 'playing', seg: ['a', 'done'], buf: [[1]] });
  h.record('stall', { state: 'stalled', stalls: 1, buf: [[1, 2]] });
  h.freeze();
  return h;
}

describe('DebugHistory', () => {
  it('đặt con trỏ ở bước cuối và dừng next ở đó', () => {
    const h = setup();
    expect(h.offset).toBe(3);
    expect(h.next()).toBe(Infinity);
    expect(h.state.state).toBe('stalled');
  });

  it('lùi dựng lại identity, keyed và appendLog', () => {
    const h = setup();
    h.prev();
    expect(h.state.state).toBe('playing');
    expect(h.state.buf).toEqual([[1]]);
    h.prev();
    expect(h.state.seg).toEqual({ a: 'loading' });
    expect(h.state.buf).toEqual([[]]);
    h.prev();
    expect(h.state.seg).toEqual({ a: 'none' });
    expect(h.prev()).toBe(-Infinity);
  });

  it('tiến lại khớp trạng thái ban đầu', () => {
    const h = setup();
    while (Number.isFinite(h.prev()));
    while (Number.isFinite(h.next()));
    expect(h.state).toEqual({ state: 'stalled', stalls: 1, seg: { a: 'done' }, buf: [[1, 2]] });
  });

  it('sparse về giá trị mặc định trước lần ghi đầu, bản gốc thì không', () => {
    const fixed = setup();
    fixed.prev();
    expect(fixed.state.stalls).toBe(0);
    const legacy = setup(true);
    legacy.prev();
    expect(legacy.state.stalls).toBe(1);
  });

  it('sparse không ghi lại giá trị trùng', () => {
    const t = sparse(0);
    t.record(0, 5);
    t.record(1, 5);
    t.record(2, 6);
    expect(t.stored()).toBe(2);
  });

  it('cost nhỏ hơn chụp toàn bộ', () => {
    const c = setup().cost();
    expect(c.tracked).toBeLessThan(c.naive);
  });
});
```
:::

## So với thư viện và chuẩn web

- **Redux DevTools** giữ danh sách action và trạng thái sau mỗi action; nhờ trạng thái bất biến nên các bản chụp chia sẻ phần không đổi. Nút "jump" là chọn một bản chụp, không cần lùi từng bước.
- **Immer** có `produceWithPatches` trả về patch và patch ngược cho mỗi lần cập nhật; lưu patch ngược là có undo theo diff, gần với track của Facebook nhưng tự động cho mọi thuộc tính.
- **rrweb** ghi lại phiên duyệt web bằng một bản chụp DOM đầy đủ và các mutation sau đó, phát lại bằng cách áp mutation; tua về trước thì dựng lại từ bản chụp gần nhất.
- **Chrome DevTools Media panel** (`chrome://media-internals`) hiện nhật ký thuộc tính của từng trình phát theo thời gian, nhưng chỉ xem, không dựng lại trạng thái ở một thời điểm.
- Trong series: [#183 store chạy theo action và nút quay về quá khứ](/blogs/facebook-store-revert-replay), [#129 phát hiện video đang kẹt](/blogs/facebook-buffering-detector), [#59 chọn bitrate theo độ tự tin phát](/blogs/facebook-abr-playback-confidence).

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

- **#254 Tua lại trạng thái debug của video** (bài này)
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




