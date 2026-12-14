import { useRef, useState } from 'react';
import { legacyRead, legacyUpdate, placeTop, resolveTooltip, updateStore, type LegacyConfig, type TooltipConfig } from '../lib/tooltipConfig';
import { Log, Stat, useLog } from './shared';

function HoverTip({ label, delay, text, position, offsetY }: { label: string; delay: number; text: string; position: string; offsetY: number | string }) {
  const [shown, setShown] = useState(false);
  const timer = useRef(0);
  const off = typeof offsetY === 'number' ? offsetY : Number.parseFloat(String(offsetY)) || 0;
  return (
    <span
      style={{ position: 'relative', display: 'inline-block', margin: '28px 16px', padding: '6px 10px', border: '1px dashed #8888', borderRadius: 6 }}
      onMouseEnter={() => {
        timer.current = window.setTimeout(() => setShown(true), delay);
      }}
      onMouseLeave={() => {
        clearTimeout(timer.current);
        setShown(false);
      }}
    >
      {label} ({delay} ms)
      {shown && (
        <span
          style={{
            position: 'absolute',
            left: 0,
            [position === 'below' ? 'top' : 'bottom']: `calc(100% + ${4 + off}px)`,
            whiteSpace: 'nowrap',
            background: '#222',
            color: '#fff',
            padding: '4px 8px',
            borderRadius: 4,
            fontSize: 12,
          }}
        >
          {text}
        </span>
      )}
    </span>
  );
}

export default function TooltipConfigDemo() {
  const { lines, add, clear } = useLog();
  const [delayAttr, setDelayAttr] = useState('0');
  const [offsetAttr, setOffsetAttr] = useState('8');
  const [posAttr, setPosAttr] = useState('abvoe');
  const [contentAttr, setContentAttr] = useState('Từ HTML');
  const [separate, setSeparate] = useState(true);
  const [store, setStore] = useState<Partial<TooltipConfig>>({});
  const [legacyStore, setLegacyStore] = useState<Partial<LegacyConfig>>({});

  const attrs: Record<string, string> = {};
  if (delayAttr !== '') attrs['data-tooltip-delay'] = delayAttr;
  if (offsetAttr !== '') attrs['data-tooltip-offsety'] = offsetAttr;
  if (posAttr !== '') attrs['data-tooltip-position'] = posAttr;
  if (contentAttr !== '') attrs['data-tooltip-content'] = contentAttr;
  const get = (n: string) => attrs[n] ?? null;

  const old = legacyRead(get, legacyStore, separate);
  const fresh = resolveTooltip(get, store);

  function patch(p: Partial<TooltipConfig>, label: string) {
    setStore((s) => updateStore(s, p));
    setLegacyStore(legacyUpdate(legacyRead(get, legacyStore, separate), p as Partial<LegacyConfig>));
    add(`JS gọi set: ${label}`, 'muted');
  }

  const rows: Array<[string, string, string, boolean]> = [
    ['Độ trễ', `${old.delay} ms`, `${fresh.config.delay} ms`, old.delay !== fresh.config.delay],
    ['Toạ độ trên (neo ở 100)', JSON.stringify(placeTop(100, old.offsetY)), JSON.stringify(placeTop(100, fresh.config.offsetY)), typeof placeTop(100, old.offsetY) === 'string'],
    ['Vị trí', old.position, fresh.config.position, old.position !== fresh.config.position],
    ['Nội dung', String(old.content), String(fresh.config.content), old.content !== fresh.config.content],
    ['Giữ khi bấm', String(!!old.persistOnClick), String(fresh.config.persistOnClick), !!old.persistOnClick !== fresh.config.persistOnClick],
  ];

  return (
    <div className='page'>
      <p className='hint'>
        Sửa các thuộc tính data-tooltip-* như khi viết trong HTML, rồi để "JS" ghi thêm vào kho. Bảng so cấu hình bản gốc đọc ra với bản
        mới. Di chuột vào hai ô nét đứt để cảm nhận độ trễ.
      </p>
      <div className='toolbar'>
        <label>
          delay <input value={delayAttr} onChange={(e) => setDelayAttr(e.target.value)} style={{ width: 60 }} />
        </label>
        <label>
          offsety <input value={offsetAttr} onChange={(e) => setOffsetAttr(e.target.value)} style={{ width: 50 }} />
        </label>
        <label>
          position <input value={posAttr} onChange={(e) => setPosAttr(e.target.value)} style={{ width: 70 }} />
        </label>
        <label>
          content <input value={contentAttr} onChange={(e) => setContentAttr(e.target.value)} style={{ width: 90 }} />
        </label>
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={() => patch({ content: 'Từ JS' }, 'nội dung "Từ JS"')}>
          JS: đặt nội dung "Từ JS"
        </button>
        <button className='btn' onClick={() => patch({ persistOnClick: true }, 'persistOnClick = true')}>
          JS: bật giữ khi bấm
        </button>
        <button className='btn' onClick={() => patch({ persistOnClick: false }, 'persistOnClick = false')}>
          JS: tắt giữ khi bấm
        </button>
        <button
          className='btn'
          onClick={() => {
            setStore({});
            setLegacyStore({});
            add('Xoá kho', 'muted');
          }}
        >
          Xoá kho
        </button>
        <button className={'btn' + (separate ? '' : ' active')} onClick={() => setSeparate((v) => !v)}>
          {separate ? 'Bản gốc: đường thuộc tính thắng' : 'Bản gốc: đường kho thắng (killswitch)'}
        </button>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <div className='log'>
        {rows.map(([name, a, b, bad]) => (
          <div key={name} className={bad ? 'warn' : 'ok'}>
            {name}: gốc {a} · mới {b}
          </div>
        ))}
        {fresh.problems.map((p) => (
          <div key={p.message} className='muted'>
            Bản mới báo: {p.message}
          </div>
        ))}
        {fresh.conflicts.map((c) => (
          <div key={c} className='muted'>
            Hai nguồn khác nhau: {c}
          </div>
        ))}
      </div>
      <div>
        <HoverTip label='Theo bản gốc' delay={old.delay} text={String(old.content ?? '')} position={old.position} offsetY={old.offsetY} />
        <HoverTip label='Theo bản mới' delay={fresh.config.delay} text={String(fresh.config.content ?? '')} position={fresh.config.position} offsetY={fresh.config.offsetY} />
      </div>
      <div className='stats'>
        <Stat label='Trường khác nhau' value={rows.filter((r) => r[3]).length} />
        <Stat label='Giá trị sai được báo' value={fresh.problems.length} />
        <Stat label='Xung đột nguồn' value={fresh.conflicts.length} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
