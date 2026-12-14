---
title: 'Học từ Facebook #167: Tự đo tỉ lệ mất log, bộ đếm trong localStorage và số thứ tự theo phiên'
description: 'Log phân tích bị mất ở hai chỗ: trong trình duyệt (tab đóng khi luồng còn dở, chưa kịp gửi) và trên đường mạng (đã gửi mà máy chủ không nhận). Không đo thì không biết số liệu thiếu bao nhiêu. FunnelLogger của Facebook đếm bắt đầu, kết thúc, huỷ vào localStorage, cứ 30 phút gửi một báo cáo "mất = còn dở trước + bắt đầu − kết thúc − huỷ − đang dở", và gắn vào mỗi log một cặp [phiên ngẫu nhiên, bộ đếm] để máy chủ đếm lỗ hổng. Bài này đọc FunnelReliabilityStatsCollector, chỉ ra chỗ công thức sai khi mở nhiều tab. Rồi viết lại.'
date: '2026-12-14T04:30'
series: facebook
seriesOrder: 167
author: hunghg255
image: https://blog.hunghg.me/blogs/fb-funnel-loss-audit.png
tags: ['facebook', 'analytics', 'logging', 'reliability', 'localstorage']
---

Biểu đồ phễu nói "70% người bắt đầu đăng bài đã đăng xong". Câu hỏi ít ai hỏi: bao nhiêu lượt đăng bài không bao giờ có dòng log nào, vì người dùng đóng tab giữa chừng, vì trang tải lại, vì request gửi log rơi trên mạng di động? Nếu những lượt đó không ngẫu nhiên (ví dụ: người dùng mạng yếu vừa hay bỏ cuộc vừa hay mất log), tỉ lệ 70% sai theo một hướng mà không ai thấy.

Facebook có một thư viện phân tích phễu phía client là `FunnelLogger`: mở một "funnel" (luồng), thêm các bước, kết thúc, rồi gửi cả luồng thành một sự kiện. Đi kèm là `FunnelReliabilityStatsCollector`, một module nhỏ đo xem chính thư viện đó làm mất bao nhiêu.

> [!TIP]
> **Tóm tắt**
> - **Mất trong trình duyệt**: đếm số lượt bắt đầu, kết thúc, huỷ vào localStorage (sống qua tải lại), và số lượt đang dở trong bộ nhớ (mất khi tải lại). Mỗi 30 phút: `mất = còn dở từ lần trước + bắt đầu − kết thúc − huỷ − đang dở`. Lượt dở lúc tab tải lại có trong "bắt đầu" nhưng không ở đâu khác, nên lộ ra thành "mất".
> - **Mất trên mạng**: mỗi sự kiện gửi đi mang `[phiên, bộ đếm]`; phiên là số ngẫu nhiên 16 bit, bộ đếm tăng 1, cả hai giữ trong localStorage. Máy chủ thấy bộ đếm nhảy từ 41 lên 43 là biết thiếu một.
> - Báo cáo gồm số tổng và số riêng cho các luồng trong danh sách theo dõi.
> - Chỗ yếu: bộ đếm trong localStorage là chung cho mọi tab, còn số đang dở là của riêng tab gửi báo cáo. Mở hai tab là công thức lệch.

<iframe class="demo-frame" src="/demos/facebook-patterns/index.html?theme=dark#/funnel-audit" title="Demo funnel-audit" loading="lazy" style="height: 900px"></iframe>

<p class="demo-links">▶ <a href="/demos/facebook-patterns/index.html#/funnel-audit" target="_blank" rel="noopener">Mở demo toàn màn hình ↗</a> · <a href="https://stackblitz.com/github/hunghg255/blog-hunghg/tree/master/examples/facebook-patterns?file=src/lib/funnelAudit.ts" target="_blank" rel="noopener">Sửa code trên StackBlitz ↗</a> · <a href="https://github.com/hunghg255/blog-hunghg/blob/master/examples/facebook-patterns/src/lib/funnelAudit.ts" target="_blank" rel="noopener">Xem source trên GitHub ↗</a></p>

Trong demo, mỗi "lượt đăng bài" có sự kiện bắt đầu và kết thúc (hoặc huỷ). Bấm "Bắt đầu 10 lượt", rồi "Tải lại tab" khi các lượt còn dở, rồi "Qua 30 phút, gửi báo cáo": bảng báo cáo đặt số mất theo công thức cạnh số mất thật, và hai số khớp. Bây giờ bật tab B, bắt đầu vài lượt ở B rồi gửi báo cáo từ A: A không thấy các lượt dở của B, nên công thức tính chúng là mất dù chúng vẫn đang chạy. Chọn "Mạng làm rơi 10%" để thấy ô "máy chủ thấy thiếu" đếm đúng số sự kiện rơi chỉ từ số thứ tự.

## Facebook làm thế nào?

### Bốn số trong localStorage và một số trong bộ nhớ

Mỗi lần `FunnelLogger` mở, kết thúc hoặc huỷ một luồng, nó gọi `onFunnelStart`, `onFunnelEnd` hoặc `onFunnelCancel` (khi cờ triển khai bật), rồi `maybeFlushFunnelLevelStats`. Module giữ:

- Trong localStorage, khoá `fas_reliability_funnel_stats_overall`: một object `{ startCount, endCount, cancelCount, prevCount, lastFlushTimestamp }`. Mỗi lần gọi đọc lên, tăng một trường, ghi xuống bằng `setItemGuarded` (ghi có bắt lỗi hết quota).
- Trong bộ nhớ, biến cấp module `p`: `+1` khi bắt đầu, `−1` khi kết thúc hoặc huỷ. Đó là số luồng đang dở **của tab này**.
- Cho các luồng có tên trong `FunnelReliabilityWhitelist`: thêm một object theo tên luồng trong khoá `fas_reliability_funnel_stats_wl`, và một bảng đang dở theo tên trong bộ nhớ. Bảng theo tên không xuống dưới 0 khi trừ (bản tổng thì có thể âm).

`maybeFlush` chỉ chạy khi đã qua 1800 giây kể từ `lastFlushTimestamp`. Khi chạy:

```js
const loss = prevCount + startCount - endCount - cancelCount - ongoing;
log('funnel_analytics_data_loss', { overall: { start, end, cancel, prev, ongoing, loss }, funnel_level_data_loss });
storage.set(KEY, { startCount: 0, endCount: 0, cancelCount: 0, prevCount: ongoing, lastFlushTimestamp: now });
```

(rút gọn). Số đang dở lúc gửi báo cáo thành `prevCount` của cửa sổ sau: những luồng bắt đầu ở cửa sổ này và kết thúc ở cửa sổ sau được cộng lại đúng chỗ.

### Vì sao công thức bắt được lượt mất

Lấy một tab, một cửa sổ. Mỗi luồng bắt đầu trong cửa sổ (hoặc còn dở từ cửa sổ trước) rơi vào đúng một trong bốn chỗ: đã kết thúc, đã huỷ, còn đang dở, hoặc biến mất. Ba chỗ đầu đếm được, nên chỗ thứ tư là phần còn lại.

Luồng biến mất thế nào? Người dùng tải lại trang. localStorage giữ nguyên `startCount` của luồng đó, nhưng biến `p` trong bộ nhớ về 0, và luồng không bao giờ có `end` hay `cancel`. Lần báo cáo sau, nó nằm trong "bắt đầu" mà không nằm ở đâu khác: `loss` tăng 1. Đó chính là những luồng mà `FunnelLogger` chưa kịp gửi sự kiện, tức là dữ liệu phễu bị mất trong trình duyệt.

### Số thứ tự để đếm mất trên mạng

Một luồng đã kết thúc vẫn có thể mất: request gửi log thất bại, bị chặn bởi trình chặn quảng cáo, trang đóng trước khi request đi. Công thức trên không thấy, vì `endCount` đã tăng.

Phần thứ hai của module: khi cờ bật, mỗi lần `FunnelLogger` gửi một luồng, nó gọi `increaseAndGetLibLevelStats()` và gắn kết quả vào sự kiện:

```js
const cur = JSON.parse(storage.getItem('fas_reliability_lib_stats_overall') || '{}');
const counter = cur.counter ? cur.counter + 1 : 1;
const session = cur.counter ? cur.session : Math.floor(Math.random() * 65536);
storage.setItem(KEY, JSON.stringify({ counter, session }));
return [session, counter];
```

(rút gọn). Phía máy chủ gom sự kiện theo `session`: nhận được bộ đếm 1, 2, 3, 5, 6 là thiếu một. Không cần đối chiếu với gì khác, chỉ cần dãy số. Có thêm một bản theo từng tên luồng trong danh sách theo dõi (`maybeIncreaseAndGetLibLevelStatsForCurFunnel`), lưu ở khoá riêng.

Hai số đo bổ sung cho nhau: công thức đếm luồng không bao giờ được gửi, số thứ tự đếm luồng được gửi mà không tới.

## Bên trong: nhiều tab làm lệch công thức

localStorage là chung cho mọi tab cùng origin. Biến `p` thì không. Hai tab cùng mở:

- Tab A bắt đầu 3 luồng, tab B bắt đầu 5 luồng. localStorage: `startCount = 8`. A có `p = 3`, B có `p = 5`.
- Cửa sổ hết, tab A là tab đầu tiên gọi `maybeFlush`: `loss = 0 + 8 − 0 − 0 − 3 = 5`. Năm luồng của B đang chạy bình thường, nhưng bị báo là mất.
- A ghi `prevCount = 3`. Sau đó B kết thúc 5 luồng: `endCount = 5`. Cửa sổ sau, nếu không có gì khác: `loss = 3 + 0 − 5 − 0 − p_A`. Nếu A vẫn còn 3 luồng dở thì `loss = −5`.

Hai sai số triệt tiêu nhau qua nhiều cửa sổ (tổng `loss` dài hạn vẫn đúng), nhưng từng báo cáo thì nhiễu, và số âm xuất hiện. Ai đọc dữ liệu cần biết điều này để không kết luận sai từ một báo cáo đơn lẻ. Bản viết lại giữ nguyên hành vi để demo cho thấy, và chú thích rằng `loss` âm nghĩa là có kết thúc của luồng mà tab báo cáo không biết đã bắt đầu.

Muốn sửa tận gốc thì mỗi tab cần đếm riêng (khoá có id tab, như [#83](/blogs/facebook-tab-subdomain-lease-longpoll) hay [#120](/blogs/facebook-storage-mutex) dùng id riêng cho mỗi tab), và báo cáo gộp các tab. Hoặc chấp nhận nhiễu, vì cách đo hiện tại rẻ: vài lần đọc ghi localStorage mỗi luồng.

Thêm một chi tiết: đọc, tăng, ghi trên localStorage không có khoá. Hai tab tăng `startCount` cùng lúc có thể ghi đè nhau và mất một lần đếm. Với một bộ đếm thống kê, sai số đó chấp nhận được.

## Viết lại

::: spoiler `src/lib/funnelAudit.ts`: bộ đếm mất log và số thứ tự theo phiên

```ts
/**
 * Tự đo xem hệ thống ghi log của chính mình làm rơi bao nhiêu sự kiện:
 * - mỗi "funnel" (một luồng thao tác có điểm đầu, điểm cuối) đếm số lần bắt đầu, kết thúc, huỷ
 *   vào localStorage, nên số đếm sống qua lần tải lại trang;
 * - cứ hết một cửa sổ thời gian thì gửi báo cáo:
 *   mất = còn dở từ cửa sổ trước + bắt đầu − kết thúc − huỷ − đang dở lúc này;
 *   rồi đặt lại số đếm, lấy "đang dở lúc này" làm "còn dở từ cửa sổ trước" của cửa sổ mới;
 * - đếm tổng và đếm riêng cho vài funnel nằm trong danh sách theo dõi;
 * - phát số thứ tự [phiên ngẫu nhiên, bộ đếm tăng dần] cho từng sự kiện, để máy chủ thấy lỗ hổng.
 * Ý tưởng từ FunnelReliabilityStatsCollector của Facebook. Đây là bản viết lại, không phải mã của Meta.
 */

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface Counts {
  start: number;
  end: number;
  cancel: number;
  /** Số funnel còn dở khi cửa sổ trước đóng. */
  prev: number;
}

export interface LossRow extends Counts {
  ongoing: number;
  loss: number;
}

export interface LossReport {
  overall: LossRow;
  funnels: Record<string, LossRow>;
  windowStartSec: number;
}

export interface FunnelAuditOptions {
  storage: KeyValueStore | null;
  /** Funnel nào được đếm riêng. */
  watched?: string[];
  windowSec?: number;
  nowMs?: () => number;
  random?: () => number;
  prefix?: string;
}

const zero = (): Counts => ({ start: 0, end: 0, cancel: 0, prev: 0 });

/** mất = prev + start − end − cancel − ongoing. Âm nghĩa là đếm thừa kết thúc (vd. tab khác). */
export function lossOf(c: Counts, ongoing: number): LossRow {
  const { start, end, cancel, prev } = c;
  return { start, end, cancel, prev, ongoing, loss: prev + start - end - cancel - ongoing };
}

export function createFunnelAudit(o: FunnelAuditOptions) {
  const p = o.prefix ?? 'funnel_audit_';
  const KEY_ALL = p + 'overall';
  const KEY_EACH = p + 'watched';
  const KEY_SEQ = p + 'seq';
  const windowSec = o.windowSec ?? 1800;
  const nowMs = o.nowMs ?? Date.now;
  const random = o.random ?? Math.random;
  const watched = new Set(o.watched ?? []);

  // "đang dở" chỉ có thể đếm trong bộ nhớ của tab này: tab khác không thấy được
  let ongoing = 0;
  const ongoingEach = new Map<string, number>();
  const nowSec = () => Math.floor(nowMs() / 1000);

  function readJson<T>(key: string): T | null {
    if (!o.storage) return null;
    try {
      const raw = o.storage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }
  function writeJson(key: string, v: unknown) {
    try {
      o.storage?.setItem(key, JSON.stringify(v));
    } catch {
      // hết quota: lần này không đếm được
    }
  }

  type Overall = Counts & { lastFlushSec: number };
  function overall(): Overall | null {
    if (!o.storage) return null;
    return readJson<Overall>(KEY_ALL) ?? { ...zero(), lastFlushSec: nowSec() };
  }

  function bump(field: 'start' | 'end' | 'cancel', funnel: string, delta: 1 | -1) {
    const all = overall();
    if (!all) return;
    all[field] += 1;
    ongoing += delta;
    writeJson(KEY_ALL, all);
    if (!watched.has(funnel)) return;
    const each = readJson<Record<string, Counts>>(KEY_EACH) ?? {};
    const row = each[funnel] ?? zero();
    row[field] += 1;
    each[funnel] = row;
    ongoingEach.set(funnel, Math.max(0, (ongoingEach.get(funnel) ?? 0) + delta));
    writeJson(KEY_EACH, each);
  }

  return {
    start: (funnel: string) => bump('start', funnel, 1),
    end: (funnel: string) => bump('end', funnel, -1),
    cancel: (funnel: string) => bump('cancel', funnel, -1),

    /** Gửi báo cáo nếu cửa sổ đã hết, không thì trả null. */
    maybeFlush(): LossReport | null {
      const all = overall();
      if (!all || nowSec() - all.lastFlushSec < windowSec) return null;
      const each = readJson<Record<string, Counts>>(KEY_EACH) ?? {};
      const report: LossReport = {
        overall: lossOf(all, ongoing),
        funnels: Object.fromEntries(
          Object.entries(each).map(([f, c]) => [f, lossOf(c, ongoingEach.get(f) ?? 0)]),
        ),
        windowStartSec: all.lastFlushSec,
      };
      writeJson(KEY_ALL, { ...zero(), prev: ongoing, lastFlushSec: nowSec() });
      writeJson(
        KEY_EACH,
        Object.fromEntries(Object.keys(each).map((f) => [f, { ...zero(), prev: ongoingEach.get(f) ?? 0 }])),
      );
      return report;
    },

    /**
     * Số thứ tự cho sự kiện kế tiếp. Phiên là số ngẫu nhiên 16 bit chọn một lần
     * rồi giữ trong storage; bộ đếm tăng 1 mỗi lần gọi.
     */
    nextSequence(): [session: number, counter: number] | null {
      if (!o.storage) return null;
      const cur = readJson<{ session: number; counter: number }>(KEY_SEQ);
      const next = cur && cur.counter
        ? { session: cur.session, counter: cur.counter + 1 }
        : { session: Math.floor(random() * 65536), counter: 1 };
      writeJson(KEY_SEQ, next);
      return [next.session, next.counter];
    },

    ongoing: () => ongoing,
    snapshot: () => overall(),
  };
}

/** Phía máy chủ: từ các số thứ tự nhận được, đếm bao nhiêu số bị thiếu theo từng phiên. */
export function countGaps(seqs: Array<[number, number]>): Record<number, { received: number; missing: number }> {
  const by = new Map<number, number[]>();
  for (const [s, c] of seqs) (by.get(s) ?? by.set(s, []).get(s)!).push(c);
  const out: Record<number, { received: number; missing: number }> = {};
  for (const [s, cs] of by) {
    const uniq = [...new Set(cs)].sort((a, b) => a - b);
    // chỉ biết thiếu ở giữa và ở đầu (từ 1); mất ở đuôi thì phải chờ số sau mới thấy
    out[s] = { received: uniq.length, missing: uniq[uniq.length - 1] - uniq.length };
  }
  return out;
}
```

:::

## Đi qua code

- **`createFunnelAudit`** nhận storage (để test dùng Map), danh sách luồng theo dõi, độ dài cửa sổ, đồng hồ và hàm ngẫu nhiên.
- **`bump`** là chung cho ba sự kiện: tăng trường tương ứng trong bản tổng, cộng `delta` vào số đang dở trong bộ nhớ, và nếu luồng được theo dõi thì làm y vậy cho bản theo tên (số đang dở theo tên kẹp ở 0 như bản gốc).
- **`maybeFlush`** trả về báo cáo thay vì tự gửi, để ứng dụng chọn cách gửi. Sau đó đặt lại mọi bộ đếm, mang số đang dở sang `prev`.
- **`lossOf`** là công thức, tách riêng để test và để phía phân tích dùng lại.
- **`nextSequence`** là `increaseAndGetLibLevelStats`: lần đầu (hoặc khi đọc lỗi) chọn phiên ngẫu nhiên 16 bit, các lần sau tăng bộ đếm.
- **`countGaps`** là phía máy chủ, để demo đếm: gom theo phiên, khử trùng, lấy số lớn nhất trừ số đã nhận. Chỉ bắt được lỗ ở giữa và ở đầu; sự kiện cuối cùng bị mất thì phải đợi sự kiện tiếp theo của phiên đó mới lộ.

## Tại sao không làm cách khác?

- **Gửi sự kiện "bắt đầu" riêng rồi đối chiếu ở máy chủ.** Gấp đôi số request, và sự kiện "bắt đầu" cũng có thể mất. Đếm ở client rồi gửi tổng mỗi 30 phút chỉ tốn một request cho cả cửa sổ.
- **Dùng `sendBeacon` lúc đóng trang để gửi các luồng dở.** Nên làm (và giảm phần mất), nhưng không thay được việc đo: không phải lúc nào trang cũng có cơ hội chạy `pagehide`, nhất là trên di động khi hệ điều hành giết tab.
- **Số thứ tự toàn cục từ máy chủ.** Cần một request để lấy số, trái mục đích. Phiên ngẫu nhiên 16 bit cộng bộ đếm cục bộ không cần phối hợp; xác suất hai trình duyệt cùng phiên là 1/65536, đủ thấp vì máy chủ còn phân biệt theo người dùng và thiết bị.
- **UUID cho phiên.** Dài hơn mà không cần thiết cho mục đích đếm lỗ.

## Edge case và cạm bẫy

- **localStorage bị tắt hoặc đầy.** Module trả về sớm khi không có storage, và `setItemGuarded` bỏ qua lỗi ghi. Báo cáo của trình duyệt đó không có; tỉ lệ mất đo được chỉ đại diện cho trình duyệt có localStorage.
- **Xoá dữ liệu trang.** Người dùng xoá localStorage thì bộ đếm về 1 với phiên mới: không sai, chỉ là một phiên mới.
- **Báo cáo chỉ gửi khi có hoạt động.** `maybeFlush` chạy sau mỗi sự kiện của luồng; tab mở mà không làm gì thì không báo cáo, và cửa sổ thực tế dài hơn 30 phút. Đọc số liệu theo tỉ lệ (`loss / start`), không theo số tuyệt đối mỗi cửa sổ.
- **Báo cáo cũng là một log.** Sự kiện `funnel_analytics_data_loss` có thể mất y như log mà nó đo. Nó gửi thưa nên ít bị ảnh hưởng hơn, nhưng không miễn nhiễm.
- **Đếm thừa vì nhiều tab** như phần trên: đọc theo xu hướng nhiều cửa sổ.

## Dùng trong dự án

```ts
import { createFunnelAudit } from './funnelAudit';

const audit = createFunnelAudit({ storage: localStorage, watched: ['checkout', 'signup'] });

export function startFlow(name: string) {
  audit.start(name);
  flush();
}

export function endFlow(name: string, payload: object) {
  const seq = audit.nextSequence();
  navigator.sendBeacon('/analytics', JSON.stringify({ name, ...payload, seq }));
  audit.end(name);
  flush();
}

function flush() {
  const report = audit.maybeFlush();
  if (report) navigator.sendBeacon('/analytics/loss', JSON.stringify(report));
}
```

Ở phía phân tích: tỉ lệ mất trong trình duyệt là `tổng loss / tổng start` theo ngày; tỉ lệ mất trên mạng là `tổng thiếu / (tổng nhận + tổng thiếu)` từ số thứ tự.

## Kiểm thử

::: spoiler Ví dụ test (bản phác, không có trong repo)

```ts
import { countGaps, createFunnelAudit } from './funnelAudit';

function memStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

test('lượt dở khi tải lại hiện thành mất', () => {
  const storage = memStore();
  let t = 0;
  const tab1 = createFunnelAudit({ storage, nowMs: () => t });
  tab1.start('a'); tab1.start('a'); tab1.start('a');
  tab1.end('a');
  const tab2 = createFunnelAudit({ storage, nowMs: () => t }); // tải lại: bộ nhớ mới
  tab2.start('a');
  t += 1800_000;
  expect(tab2.maybeFlush()!.overall).toMatchObject({ start: 4, end: 1, ongoing: 1, loss: 2 });
});

test('số thứ tự: đếm lỗ theo phiên', () => {
  expect(countGaps([[7, 1], [7, 2], [7, 4], [9, 1]])).toEqual({ 7: { received: 3, missing: 1 }, 9: { received: 1, missing: 0 } });
});
```

:::

## So với thư viện và chuẩn web

- **`navigator.sendBeacon`** và **`fetch(..., { keepalive: true })`** giảm mất log lúc đóng trang; sự kiện **`pagehide`** và **`visibilitychange`** là chỗ đáng tin nhất để gửi, `unload` thì không.
- **Reporting API** của trình duyệt gửi báo cáo lỗi (CSP, deprecation) theo lô, có thử lại; không dùng được cho log của ứng dụng.
- Các SDK phân tích như **Segment**, **Amplitude**, **PostHog** có hàng đợi lưu trong localStorage và thử lại; phần lớn không công bố tỉ lệ mất cho bạn đo.
- Số thứ tự để phát hiện mất gói là kỹ thuật cũ của giao thức mạng (TCP, RTP); ở đây nó được dùng ở tầng ứng dụng.
- Trong series: [#7](/blogs/facebook-batch-logger) (logger gom lô), [#123](/blogs/facebook-persisted-queue) (hàng đợi lưu bền), [#125](/blogs/facebook-log-suppressor) (chặn log trùng), [#120](/blogs/facebook-storage-mutex) (khoá giữa các tab bằng storage).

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
- **#167 Tự đo tỉ lệ mất log** (bài này)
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




