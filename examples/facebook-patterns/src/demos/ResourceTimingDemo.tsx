import { useState } from 'react';
import { attribute, cacheStatus, createRequestLog, type AttributedRow, type TimingEntry } from '../lib/resourceTiming';

const ORIGIN = 5_000;

/** Kịch bản giả lập: hai request cùng URL chạy chồng nhau, một file JS có query phiên bản, một ảnh không qua sổ, một file khác origin. */
function scenario(naive: boolean) {
  const log = createRequestLog();
  const mark = (uri: string, sent: number, recv: number) => {
    const id = log.start(uri);
    log.sent(id, ORIGIN + sent);
    log.received(id, ORIGIN + recv);
    return id;
  };
  const ids = {
    a: mark('/api/feed', 100, 420),
    b: mark('/api/feed', 180, 300),
    js: mark('/rsrc/app.js', 40, 260),
  };
  const entries: TimingEntry[] = [
    { name: '/api/feed', initiatorType: 'xmlhttprequest', startTime: 185, responseEnd: 295, duration: 1, transferSize: 2400, encodedBodySize: 2100, decodedBodySize: 8000 },
    { name: '/api/feed', initiatorType: 'xmlhttprequest', startTime: 105, responseEnd: 410, duration: 1, transferSize: 2600, encodedBodySize: 2300, decodedBodySize: 9100 },
    { name: '/rsrc/app.js?v=7', initiatorType: 'script', startTime: 45, responseEnd: 250, duration: 1, transferSize: 0, encodedBodySize: 40000, decodedBodySize: 150000 },
    { name: '/img/avatar.jpg', initiatorType: 'img', startTime: 60, responseEnd: 140, duration: 1, transferSize: 5300, encodedBodySize: 5000, decodedBodySize: 5000 },
    { name: 'https://cdn.example/font.woff2', initiatorType: 'css', startTime: 70, responseEnd: 160, duration: 1, transferSize: 0, encodedBodySize: 0, decodedBodySize: 0 },
    { name: '/api/old', initiatorType: 'xmlhttprequest', startTime: -20, responseEnd: 10, duration: 1 },
  ];
  if (!naive) return { rows: attribute(entries, log.byUri(), ORIGIN, ORIGIN), ids };
  // Cách ngây thơ: xử lý theo thứ tự xong (như khi đọc từ PerformanceObserver) và lấy bản ghi đầu tiên cùng URL, không xem thời gian.
  const byUri = log.byUri();
  const rows: AttributedRow[] = entries
    .filter((e) => e.startTime + ORIGIN > ORIGIN)
    .sort((a, b) => a.responseEnd - b.responseEnd)
    .map((e) => ({ name: e.name, initiatorType: e.initiatorType, start: e.startTime + ORIGIN, end: e.responseEnd + ORIGIN, request: byUri.get(e.name.split('?')[0])?.shift() ?? null, transferSize: e.transferSize, encodedBodySize: e.encodedBodySize }));
  return { rows, ids };
}

export default function ResourceTimingDemo() {
  const [naive, setNaive] = useState(false);
  const { rows, ids } = scenario(naive);
  const [real, setReal] = useState<Record<string, Record<string, number>> | null>(null);

  const label = (r: AttributedRow) => {
    if (!r.request) return '—';
    const k = Object.entries(ids).find(([, v]) => v === r.request!.uid)?.[0];
    return `${k} (${r.request.uid})`;
  };

  const readReal = () => {
    const out: Record<string, Record<string, number>> = {};
    for (const e of performance.getEntriesByType('resource') as PerformanceResourceTiming[]) {
      const g = (out[e.initiatorType] ??= { cache: 0, network: 0, unknown: 0 });
      g[cacheStatus(e)]++;
    }
    setReal(out);
  };

  return (
    <div className='page'>
      <p className='hint'>
        Resource Timing không cho biết entry nào là của request nào. Sổ request của ứng dụng ghi lúc gửi và lúc nhận; entry được ghép với bản ghi đầu
        tiên cùng URL (thử cả bản bỏ query) mà <b>bao</b> được khoảng thời gian của entry. Mỗi bản ghi chỉ ghép một lần.
      </p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={naive} onChange={(e) => setNaive(e.target.checked)} /> Ghép ngây thơ: theo thứ tự xong, chỉ xem URL
        </label>
        <button className='btn' onClick={readReal}>
          Đọc Resource Timing thật của trang này
        </button>
      </div>
      <table className='card' style={{ width: '100%', fontSize: 13 }}>
        <thead>
          <tr>
            <th align='left'>Entry</th>
            <th>Bắt đầu → xong (ms)</th>
            <th>Ghép với</th>
            <th>Cache</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const s = cacheStatus(r as Pick<TimingEntry, 'transferSize' | 'decodedBodySize'>);
            return (
              <tr key={i}>
                <td>
                  <code>{r.name}</code> <span className='muted'>{r.initiatorType}</span>
                </td>
                <td align='center'>
                  {r.start - ORIGIN} → {r.end - ORIGIN}
                </td>
                <td align='center'>{label(r)}</td>
                <td align='center'>
                  <span className={`badge ${s === 'cache' ? 'ok' : s === 'unknown' ? 'warn' : ''}`}>{s}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className='muted'>
        Sổ có a: gửi 100, nhận 420; b: gửi 180, nhận 300; js: gửi 40, nhận 260. Bật ghép ngây thơ: entry xong lúc 295 (của b) bị ghép với a vì a nằm trước trong sổ. Entry <code>/api/old</code> nằm trước cửa sổ nên bị lọc. Font khác origin có
        mọi kích thước bằng 0: bản gốc đếm là cache, ở đây là <code>unknown</code>.
      </p>
      {real && (
        <div className='grid'>
          {Object.entries(real).map(([type, g]) => (
            <div className='card' key={type}>
              <b>{type}</b>
              <div className='muted'>
                cache {g.cache} · mạng {g.network} · không rõ {g.unknown}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
