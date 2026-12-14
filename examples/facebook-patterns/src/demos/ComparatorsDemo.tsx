import { useMemo, useState } from 'react';
import {
  byKey,
  checkComparator,
  legacyNullableString,
  legacyNumeric,
  legacyReverse,
  nullsLast,
  numberCompare,
  textCompare,
  thenBy,
  type Compare,
} from '../lib/comparators';
import { Stat } from './shared';

type Row = { name: string | null; spend?: number };

const ROWS: Row[] = [
  { name: 'Chiến dịch 10', spend: 1200 },
  { name: 'chiến dịch 2', spend: 0 },
  { name: null, spend: 300 },
  { name: 'Chiến dịch 1' },
  { name: 'Áo mùa hè', spend: Number.NaN },
  { name: null },
  { name: 'ao thun', spend: 300 },
];

type SortKey = 'name' | 'spend';

const label = (r: Row) => `${r.name ?? '(chưa đặt tên)'}`;

export default function ComparatorsDemo() {
  const [key, setKey] = useState<SortKey>('name');
  const [desc, setDesc] = useState(false);
  const [legacy, setLegacy] = useState(false);

  const cmp: Compare<Row> = useMemo(() => {
    if (legacy) {
      const base = key === 'name' ? legacyNullableString<Row>((r) => r.name) : legacyNumeric<Row>((r) => r.spend);
      return desc ? legacyReverse(base) : base;
    }
    const byName = byKey<Row, string | null>((r) => r.name, nullsLast(textCompare, desc ? 'desc' : 'asc'));
    const bySpend = byKey<Row, number | undefined>((r) => r.spend, nullsLast(numberCompare, desc ? 'desc' : 'asc'));
    return key === 'name' ? thenBy(byName, bySpend) : thenBy(bySpend, byName);
  }, [key, desc, legacy]);

  const sorted = useMemo(() => [...ROWS].sort(cmp), [cmp]);
  const issues = useMemo(() => checkComparator(cmp, ROWS, label), [cmp]);

  return (
    <div className='page'>
      <p className='hint'>
        Bảng chiến dịch quảng cáo với cột tên (có dòng chưa đặt tên) và cột chi tiêu (có dòng chưa có số, có dòng NaN). Bấm tiêu đề cột để sắp xếp.
      </p>
      <div className='toolbar'>
        <button className={'btn' + (key === 'name' ? ' active' : '')} onClick={() => setKey('name')}>
          Theo tên
        </button>
        <button className={'btn' + (key === 'spend' ? ' active' : '')} onClick={() => setKey('spend')}>
          Theo chi tiêu
        </button>
        <button className={'btn' + (desc ? ' active' : '')} onClick={() => setDesc(!desc)}>
          {desc ? 'Đang giảm dần' : 'Đang tăng dần'}
        </button>
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy(!legacy)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div className='log'>
        {sorted.map((r, i) => (
          <div key={i}>
            {label(r)} · {r.spend === undefined ? 'chưa có số' : Number.isNaN(r.spend) ? 'NaN' : r.spend.toLocaleString('vi-VN') + 'đ'}
          </div>
        ))}
      </div>
      <div className='stats'>
        <Stat label='Vi phạm quy tắc so sánh' value={issues.length} />
      </div>
      <div className='log'>
        {issues.length === 0 ? <div className='muted'>Hàm so sánh đúng cả ba quy tắc trên bảng này.</div> : null}
        {issues.map((x, i) => (
          <div key={i} className='muted'>
            {x.rule}: {x.detail}
          </div>
        ))}
      </div>
    </div>
  );
}
