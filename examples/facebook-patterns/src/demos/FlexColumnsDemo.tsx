import { useState } from 'react';
import { adjustColumnWidths, naiveSplit, splitByWeights, type ColumnSpec } from '../lib/flexColumns';
import { Stat } from './shared';

const COLUMNS: ColumnSpec[] = [
  { key: 'Mã', width: 60 },
  { key: 'Chiến dịch', width: 140, flexGrow: 2 },
  { key: 'Trạng thái', width: 90, flexGrow: 1 },
  {
    key: 'Kết quả',
    width: 0,
    flexGrow: 1,
    children: [
      { key: 'Hiển thị', width: 80 },
      { key: 'Nhấp', width: 60 },
    ],
  },
];

const COLORS = ['#4285f4', '#34a853', '#fbbc05', '#ea4335', '#9c27b0', '#00acc1'];

export default function FlexColumnsDemo() {
  const [available, setAvailable] = useState(620);
  const [mode, setMode] = useState<'facebook' | 'byWidth'>('facebook');
  const { grouped, flattened, extra } = adjustColumnWidths(COLUMNS, available, { groupFlex: mode });
  const leafSum = flattened.reduce((s, c) => s + c.width, 0);
  const groupSum = grouped.reduce((s, c) => s + c.width, 0);

  const weights = [1, 1, 1];
  const fair = splitByWeights(weights, 100);
  const naive = naiveSplit(weights, 100);

  return (
    <div className='page'>
      <p className='hint'>
        Kéo thanh trượt để đổi chiều rộng khung. Phần dư chia theo flexGrow (Chiến dịch 2, Trạng thái 1, nhóm Kết quả 1). Flex của nhóm nằm ở chính nhóm, hai cột con đều flexGrow 0.
      </p>
      <div className='toolbar'>
        <label>
          Khung rộng {available}px{' '}
          <input type='range' min={300} max={900} value={available} onChange={(e) => setAvailable(+e.target.value)} />
        </label>
        <button className={mode === 'facebook' ? 'btn primary' : 'btn'} onClick={() => setMode('facebook')}>
          Như bản gốc
        </button>
        <button className={mode === 'byWidth' ? 'btn primary' : 'btn'} onClick={() => setMode('byWidth')}>
          Chia phần nhóm cho con
        </button>
      </div>
      <div className='stats'>
        <Stat label='Phần dư' value={`${extra}px`} />
        <Stat label='Tổng cột cấp 1' value={`${groupSum}px`} />
        <Stat label='Tổng cột lá (vẽ ra)' value={`${leafSum}px`} />
      </div>
      <div className='card' style={{ overflowX: 'auto' }}>
        <div style={{ width: available, border: '1px dashed rgba(127,127,127,.6)', boxSizing: 'content-box' }}>
          <div style={{ display: 'flex' }}>
            {grouped.map((c, i) => (
              <div key={c.key} style={{ width: c.width, flex: 'none', background: COLORS[i] + '55', borderRight: '1px solid rgba(0,0,0,.2)', fontSize: 12, padding: '4px 0', textAlign: 'center', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                {c.key} · {c.width}
              </div>
            ))}
          </div>
          <div style={{ display: 'flex' }}>
            {flattened.map((c, i) => (
              <div key={c.key} style={{ width: c.width, flex: 'none', background: COLORS[(i + 1) % COLORS.length] + '88', borderRight: '1px solid rgba(0,0,0,.2)', fontSize: 12, padding: '10px 0', textAlign: 'center', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                {c.key} · {c.width}
              </div>
            ))}
          </div>
        </div>
        {leafSum < available && available > 360 && (
          <p className='warn' style={{ marginTop: 8 }}>
            Cột lá thiếu {available - leafSum}px so với khung: phần dư của nhóm Kết quả không tới được cột con nào.
          </p>
        )}
      </div>
      <div className='card'>
        <b>Chia 100px cho ba cột flexGrow 1</b>
        <p className='muted'>
          Nồi còn lại: [{fair.join(', ')}] = {fair.reduce((a, b) => a + b, 0)}px. Làm tròn từng cột: [{naive.join(', ')}] ={' '}
          {naive.reduce((a, b) => a + b, 0)}px, hụt 1px.
        </p>
      </div>
    </div>
  );
}
