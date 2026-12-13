import { useState } from 'react';
import { RESOURCE_CONFIG, buildSegments, buildSegmentsLikeOriginal, cloneConfig, flatten, type BuildResult, type Marks, type TimingConfig } from '../lib/timingSegments';
import { Stat } from './shared';

const ENTRIES: { name: string; marks: Marks }[] = [
  {
    name: 'ảnh có chuyển hướng, HTTPS',
    marks: { startTime: 100, redirectStart: 104, redirectEnd: 160, fetchStart: 163, domainLookupStart: 165, domainLookupEnd: 190, connectStart: 190, secureConnectionStart: 205, connectEnd: 240, requestStart: 242, responseStart: 300, responseEnd: 360 },
  },
  {
    name: 'script cùng origin, kết nối dùng lại',
    marks: { startTime: 120, fetchStart: 121, domainLookupStart: 121, domainLookupEnd: 121, connectStart: 121, connectEnd: 121, requestStart: 130, responseStart: 210, responseEnd: 260 },
  },
  {
    name: 'font khác origin, không có Timing-Allow-Origin',
    marks: { startTime: 140, fetchStart: 140, responseEnd: 330 },
  },
];

const COLORS = { client_wait: '#9aa0a6', resource_wait: '#4285f4', unknown: '#f29900' };
const SCALE = 2;
const START = 90;

function Waterfall({ r }: { r: BuildResult }) {
  const rows = flatten(r.roots);
  return (
    <div style={{ fontSize: 12 }}>
      {rows.map(({ seg, depth }) => (
        <div key={seg.description} style={{ display: 'flex', alignItems: 'center', gap: 8, height: 20 }}>
          <span style={{ width: 150, paddingLeft: Math.min(depth, 6) * 6, whiteSpace: 'nowrap', overflow: 'hidden' }}>{seg.description}</span>
          <div style={{ position: 'relative', flex: 1, height: 12 }}>
            <div
              title={`${seg.begin}–${seg.end}ms`}
              style={{ position: 'absolute', left: (seg.begin - START) * SCALE, width: Math.max(2, (seg.end - seg.begin) * SCALE), height: 12, background: COLORS[seg.category], borderRadius: 2 }}
            />
          </div>
          <span className='muted' style={{ width: 60, textAlign: 'right' }}>
            {seg.end - seg.begin}ms
          </span>
        </div>
      ))}
      {rows.length === 0 && <p className='muted'>Không có đoạn nào.</p>}
    </div>
  );
}

export default function TimingSegmentsDemo() {
  const [shared, setShared] = useState(false);
  // dựng lại mỗi lần vẽ: bản "như gốc" dùng chung MỘT cấu hình cho cả ba bản ghi, theo thứ tự
  // demo vẽ theo mili giây tính từ lúc trang mở, nên dùng 'absolute' (không cộng navigationStart)
  const sharedConfig: TimingConfig = { ...cloneConfig(RESOURCE_CONFIG), valueType: 'absolute' };
  const local: TimingConfig = { ...RESOURCE_CONFIG, valueType: 'absolute' };
  const results = ENTRIES.map((e) => (shared ? buildSegmentsLikeOriginal(e.marks, sharedConfig) : buildSegments(e.marks, local)));
  const total = results.reduce((s, r) => s + r.list.length, 0);
  const changed = sharedConfig.timingMap.filter((r, i) => r.begin !== RESOURCE_CONFIG.timingMap[i].begin || r.end !== RESOURCE_CONFIG.timingMap[i].end);

  return (
    <div className='page'>
      <p className='hint'>
        Mỗi bản ghi Resource Timing là một loạt mốc phẳng. Một bảng luật biến chúng thành các đoạn chờ (xám) và đoạn mạng (xanh), mỗi đoạn nối vào đoạn kết thúc ngay trước nó.
        Mốc bằng 0 thì bỏ, nên "mốc liền sau" thay đổi theo từng bản ghi. Bật "dùng chung cấu hình như bản gốc" để thấy bản ghi thứ hai và thứ ba mất đoạn: bản gốc ghi đè luật sau lần
        giải đầu tiên.
      </p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={shared} onChange={(e) => setShared(e.target.checked)} /> Dùng chung cấu hình như bản gốc
        </label>
      </div>
      <div className='stats'>
        <Stat label='Tổng số đoạn' value={total} />
        <Stat label='Luật bị ghi đè' value={shared ? changed.length : 0} />
      </div>
      {ENTRIES.map((e, i) => (
        <div key={e.name} className='card'>
          <b>
            {i + 1}. {e.name}
          </b>{' '}
          <span className='muted'>({results[i].list.length} đoạn)</span>
          <Waterfall r={results[i]} />
        </div>
      ))}
      {shared && changed.length > 0 && (
        <p className='warn'>
          Sau bản ghi đầu: {changed.map((r) => `${r.description} thành ${r.begin} → ${r.end}`).join('; ')}.
        </p>
      )}
    </div>
  );
}
