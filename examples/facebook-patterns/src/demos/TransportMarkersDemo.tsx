import { useState } from 'react';
import { Reviver } from '../lib/transportMarkers';
import { Log, Stat, useLog } from './shared';

const PAYLOAD = {
  button: { __m: 'LikeButton' },
  dialog: { __m: 'ShareDialog', __lazy: true },
  theme: { __rc: ['DarkTheme', 'gk_dark_mode'] },
  theme2: { __rc: ['DarkTheme', 'gk_dark_mode'] },
  target: { __rel: 1 },
  counts: { __map: [['like', 12], ['share', { __m: 'ShareCounter' }]] },
  tags: { __set: ['a', 'b', 'a'] },
  comment: { __bbox: { text: 'người dùng gõ {"__m":"x"}', raw: { __m: 'KhongNap' } } },
};

const describe = (v: unknown): string => {
  if (typeof v === 'function') return 'hàm (nạp khi gọi)';
  if (v instanceof Map) return `Map(${v.size}) {${[...v].map(([k, x]) => `${k} → ${describe(x)}`).join(', ')}}`;
  if (v instanceof Set) return `Set(${v.size}) {${[...v].join(', ')}}`;
  if (v && typeof v === 'object' && 'module' in v) return `module ${(v as { module: string }).module}`;
  return JSON.stringify(v);
};

export default function TransportMarkersDemo() {
  const { lines, add, clear } = useLog(30);
  const [out, setOut] = useState<Record<string, unknown> | null>(null);
  const [loaded, setLoaded] = useState(0);
  const [exposures, setExposures] = useState(0);

  const run = () => {
    clear();
    let n = 0;
    let e = 0;
    const reviver = new Reviver({
      requireModule: (name) => {
        n++;
        setLoaded(n);
        add(`nạp module ${name}`, 'warn');
        return { module: name };
      },
      relativeTo: { module: 'phần tử gốc của yêu cầu' },
      onExposure: (id) => {
        e++;
        setExposures(e);
        add(`ghi đã thấy ${id} (một lần)`, 'muted');
      },
    });
    setLoaded(0);
    setExposures(0);
    const r = reviver.reviveValue<Record<string, unknown>>(structuredClone(PAYLOAD));
    setOut(r);
    add(`hồi sinh xong, duyệt ${reviver.visited} nút`, 'ok');
  };

  const callLazy = () => {
    if (out && typeof out.dialog === 'function') {
      const m = (out.dialog as () => unknown)();
      add(`gọi dialog() → ${describe(m)}`, 'ok');
    }
  };

  return (
    <div className='page'>
      <p className='hint'>Payload JSON bên trái có các "dấu" như __m, __lazy, __rc, __map. Hồi sinh thay chúng bằng giá trị sống ở bên phải.</p>
      <div className='toolbar'>
        <button className='btn' onClick={run}>
          Hồi sinh payload
        </button>
        <button className='btn' onClick={callLazy} disabled={!out}>
          Gọi dialog()
        </button>
        <button className='btn' onClick={() => (setOut(null), clear(), setLoaded(0), setExposures(0))}>
          Làm lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Module đã nạp' value={loaded} />
        <Stat label='Lần ghi đã thấy' value={exposures} />
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <pre className='card' style={{ flex: '1 1 260px', fontSize: 12, whiteSpace: 'pre-wrap', margin: 0 }}>
          {JSON.stringify(PAYLOAD, null, 1)}
        </pre>
        <div className='card' style={{ flex: '1 1 260px', fontSize: 12 }}>
          {out
            ? Object.entries(out).map(([k, v]) => (
                <div key={k}>
                  <b>{k}</b>: {describe(v)}
                </div>
              ))
            : 'Chưa hồi sinh'}
        </div>
      </div>
      <Log lines={lines} />
    </div>
  );
}
