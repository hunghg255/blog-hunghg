import { useState } from 'react';
import { niceDomain, shortFormat, tickStep, ticks } from '../lib/tickLabels';
import { Stat } from './shared';

const CASES = [
  { label: 'Lượt xem 1 000 tới 1 600', lo: 1000, hi: 1600 },
  { label: 'Doanh thu 3,7 tới 71,2', lo: 3.7, hi: 71.2 },
  { label: 'Chênh lệch -47 tới -13', lo: -47, hi: -13 },
  { label: 'Người theo dõi 1 000 000 tới 1 003 000', lo: 1_000_000, hi: 1_003_000 },
];

export default function TickLabelsDemo() {
  const [c, setC] = useState(0);
  const [count, setCount] = useState(12);
  const [legacy, setLegacy] = useState(false);
  const [nice, setNice] = useState(true);
  const { lo, hi } = CASES[c];
  const [nlo, nhi] = nice ? niceDomain(lo, hi) : [lo, hi];
  const r = ticks(nlo, nhi, count, { legacyNegative: legacy });
  const raw = ticks(nlo, nhi, count, { format: String, legacyNegative: legacy });
  const W = 520;
  const x = (v: number) => ((v - nlo) / (nhi - nlo || 1)) * W;
  return (
    <div className='page'>
      <p className='hint'>
        Chọn dữ liệu và số vạch mong muốn. Với nhãn rút gọn, bước 50 trên trục 1 000 tới 1 600 cho ra "1,1K" hai lần, nên số vạch bị giảm
        dần tới khi hết trùng. Tắt nới miền với dữ liệu toàn số âm rồi bật lỗi gốc: vạch -10 nằm ngoài miền -47 tới -13.
      </p>
      <div className='toolbar'>
        {CASES.map((k, i) => (
          <button key={k.label} className={'btn' + (i === c ? ' active' : '')} onClick={() => setC(i)}>
            {k.label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        {[4, 6, 8, 12].map((n) => (
          <button key={n} className={'btn' + (n === count ? ' active' : '')} onClick={() => setCount(n)}>
            {n} vạch
          </button>
        ))}
        <button className={'btn' + (nice ? ' active' : '')} onClick={() => setNice(!nice)}>
          {nice ? 'Nới miền: bật' : 'Nới miền: tắt'}
        </button>
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy(!legacy)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <svg viewBox={`-30 -10 ${W + 60} 60`} style={{ width: '100%', maxWidth: 640 }}>
        <line x1={0} x2={W} y1={10} y2={10} stroke='currentColor' opacity={0.5} />
        {r.ticks.map((t) => (
          <g key={t} transform={`translate(${x(t)},10)`}>
            <line y1={0} y2={6} stroke='currentColor' />
            <text y={22} textAnchor='middle' fontSize={11} fill='currentColor'>
              {shortFormat(t)}
            </text>
            {(t < nlo || t > nhi) && <circle r={4} cy={-6} fill='crimson' />}
          </g>
        ))}
      </svg>
      <div className='stats'>
        <Stat label='Miền dữ liệu' value={`${lo} … ${hi}`} />
        <Stat label='Miền sau khi nới' value={`${nlo} … ${nhi}`} />
        <Stat label='Số vạch đã thử' value={r.tries.join(' → ')} />
        <Stat label='Bước cuối' value={tickStep(nlo, nhi, r.tries[r.tries.length - 1])} />
      </div>
      <div className='card muted'>
        Nhãn đầy đủ thì không trùng, nên giữ {raw.ticks.length} vạch: {raw.ticks.join(', ')}. Nhãn rút gọn: {r.ticks.map(shortFormat).join(', ')}.
      </div>
    </div>
  );
}
