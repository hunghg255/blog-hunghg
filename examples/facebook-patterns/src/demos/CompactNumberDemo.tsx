import { useMemo, useState } from 'react';
import { EN_SHORT, VI_LONG, VI_SHORT, summarizeNaive, summarizeNumber, type CompactOptions, type PatternTable } from '../lib/compactNumber';
import './CompactNumberDemo.css';

const SAMPLES = [999, 1000, 1049, 1150, 1234, 9950, 9999, 12345, 99950, 123456, 999499, 999950, 1234567, 1e9, 1.5e12];

const TABLES: Record<string, { patterns: PatternTable; decimal: string; group: string; intl: string; display: 'short' | 'long' }> = {
  vi: { patterns: VI_SHORT, decimal: ',', group: '.', intl: 'vi', display: 'short' },
  'vi-long': { patterns: VI_LONG, decimal: ',', group: '.', intl: 'vi', display: 'long' },
  en: { patterns: EN_SHORT, decimal: '.', group: ',', intl: 'en', display: 'short' },
};

export default function CompactNumberDemo() {
  const [lang, setLang] = useState<keyof typeof TABLES>('vi');
  const [mode, setMode] = useState<'round' | 'truncate'>('round');
  const [value, setValue] = useState(999_940);
  const t = TABLES[lang];
  const base: CompactOptions = { patterns: t.patterns, decimal: t.decimal, group: t.group, mode };
  const intl = useMemo(
    () => new Intl.NumberFormat(t.intl, { notation: 'compact', compactDisplay: t.display, roundingMode: mode === 'truncate' ? 'trunc' : 'halfExpand' } as Intl.NumberFormatOptions),
    [t, mode],
  );
  const rows = [value, ...SAMPLES.filter((x) => x !== value)];

  return (
    <div className='page cn-demo'>
      <h1>Rút gọn số: 1,2K, 3,4 triệu</h1>
      <p className='hint'>
        Mỗi bậc có một mẫu: cần mấy chữ số nguyên, hậu tố gì. Làm tròn ở bậc 5 có thể ra 1000,0 (tràn), khi đó phải tính lại ở bậc 6. Cột “ngây thơ” không kiểm tra tràn nên in ra 1000K.
      </p>
      <div className='toolbar'>
        <label>
          Mẫu{' '}
          <select value={lang} onChange={(e) => setLang(e.target.value as keyof typeof TABLES)}>
            <option value='vi'>Tiếng Việt, ngắn (như Facebook)</option>
            <option value='vi-long'>Tiếng Việt, dài</option>
            <option value='en'>Tiếng Anh, ngắn</option>
          </select>
        </label>
        <label>
          Kiểu{' '}
          <select value={mode} onChange={(e) => setMode(e.target.value as 'round' | 'truncate')}>
            <option value='round'>làm tròn</option>
            <option value='truncate'>cắt bớt</option>
          </select>
        </label>
        <label>
          Số lượt thích{' '}
          <input type='number' value={value} onChange={(e) => setValue(Math.max(0, Math.floor(+e.target.value || 0)))} style={{ width: 140 }} />
        </label>
        <button className='btn' onClick={() => setValue((v) => v + 1)}>
          +1
        </button>
        <button className='btn' onClick={() => setValue((v) => v + 10)}>
          +10
        </button>
      </div>
      <div className='cn-like'>
        <span className='cn-thumb' aria-hidden>
          👍
        </span>
        <b>{summarizeNumber(value, base)}</b>
        <span className='muted'>({value.toLocaleString(t.intl)})</span>
      </div>
      <table className='cn-table'>
        <thead>
          <tr>
            <th>Số</th>
            <th>Bản viết lại</th>
            <th>Như bản gốc (toFixed)</th>
            <th>Ngây thơ</th>
            <th>Intl.NumberFormat compact</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((n, i) => {
            const mine = summarizeNumber(n, base);
            const legacy = summarizeNumber(n, { ...base, arithmetic: 'tofixed' });
            const naive = summarizeNaive(n, t.patterns);
            return (
              <tr key={n} className={i === 0 ? 'cn-current' : undefined}>
                <td>{n.toLocaleString(t.intl)}</td>
                <td>{mine}</td>
                <td className={legacy !== mine ? 'cn-diff' : undefined}>{legacy}</td>
                <td className={naive !== mine ? 'cn-diff' : undefined}>{naive}</td>
                <td>{intl.format(n)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className='hint'>Ô tô màu là chỗ khác bản viết lại. 1150 và 9950: toFixed làm tròn trên số thực nhị phân (1,15 thực ra là 1,1499…). Cột ngây thơ luôn dùng chế độ làm tròn và mẫu ba bậc một.</p>
    </div>
  );
}
