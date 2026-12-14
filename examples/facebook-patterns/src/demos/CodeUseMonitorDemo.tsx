import { useRef, useState } from 'react';
import { createCodeUseMonitor, type CodeUseRecord, type OwnerNode } from '../lib/codeUseMonitor';
import { Stat } from './shared';

const chain = (...names: string[]): OwnerNode | null => names.reduceRight<OwnerNode | null>((parent, type) => ({ type, return: parent }), null);

const CALLS: Record<string, { owner: string[]; value: unknown }> = {
  'Gọi từ Feed › Story › Time': { owner: ['StoryTimestamp', 'Story', 'Feed'], value: '2026-12-18 16:30' },
  'Gọi từ Composer › Schedule': { owner: ['SchedulePicker', 'Composer'], value: '18/12/2026' },
  'Truyền object lạ': { owner: ['AdsReport', 'AdsManager'], value: { year: 2026, email: 'ai@example.com' } },
};

export default function CodeUseMonitorDemo() {
  const [dedupe, setDedupe] = useState(true);
  const [sample, setSample] = useState(1);
  const [records, setRecords] = useState<CodeUseRecord[]>([]);
  const [calls, setCalls] = useState(0);
  const owner = useRef<OwnerNode | null>(null);
  const mon = useRef<ReturnType<typeof createCodeUseMonitor> | null>(null);
  const get = () =>
    (mon.current ??= createCodeUseMonitor({
      send: (r) => setRecords((rs) => [r, ...rs].slice(0, 8)),
      getOwner: () => owner.current,
      getStack: () => ['formatLegacyDate', 'render'],
      dedupe,
      maxString: 40,
    }));

  // API cũ cần bỏ: nhận chuỗi hoặc object bất kỳ
  const formatLegacyDate = (v: unknown) => {
    if (typeof v === 'string') get().monitor('date_legacy_string_ctor', { length: v.length }, { sampleRate: sample, includeStack: true });
    else if (v && typeof v === 'object') get().monitor('date_legacy_object_ctor', { value: v, className: v.constructor?.name ?? '' }, { sampleRate: sample });
    return String(v);
  };

  const reset = (d = dedupe, s = sample) => {
    mon.current = null;
    setDedupe(d);
    setSample(s);
    setRecords([]);
    setCalls(0);
  };
  const m = mon.current;
  return (
    <div className='page'>
      <p className='hint'>Hàm formatLegacyDate là API cũ. Mỗi lần nó bị gọi, ta ghi lại tên sự kiện, chuỗi component đã gọi và hình dạng dữ liệu, không ghi giá trị trong object.</p>
      <div className='toolbar'>
        {Object.entries(CALLS).map(([label, c]) => (
          <button
            key={label}
            className='btn'
            onClick={() => {
              owner.current = chain(...c.owner);
              formatLegacyDate(c.value);
              setCalls((n) => n + 1);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <button className={'btn' + (dedupe ? ' active' : '')} onClick={() => reset(!dedupe, sample)}>
          Gộp trùng: {dedupe ? 'bật' : 'tắt'}
        </button>
        <button className='btn' onClick={() => reset(dedupe, sample === 1 ? 4 : 1)}>
          Lấy mẫu: 1/{sample}
        </button>
      </div>
      <div className='stats'>
        <Stat label='Lần gọi API cũ' value={calls} />
        <Stat label='Bản ghi đã gửi' value={m?.sent ?? 0} />
        <Stat label='Bỏ do lấy mẫu' value={m?.sampledOut ?? 0} />
      </div>
      <pre className='card' style={{ fontSize: 12, whiteSpace: 'pre-wrap', maxHeight: 260, overflow: 'auto' }}>
        {records.length ? records.map((r) => JSON.stringify(r)).join('\n\n') : 'Chưa có bản ghi'}
      </pre>
    </div>
  );
}
