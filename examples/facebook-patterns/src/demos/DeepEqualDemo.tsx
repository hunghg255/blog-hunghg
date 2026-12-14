import { useState } from 'react';
import { deepCompare, deepEquals } from '../lib/deepEqual';
import { Stat } from './shared';

type Case = { label: string; a: () => unknown; b: () => unknown; note: string };

const CASES: Case[] = [
  { label: '[1, 2, 3] và [3, 2, 1]', a: () => [1, 2, 3], b: () => [3, 2, 1], note: 'Thứ tự mảng: so sâu thường coi khác, so kiểu tập hợp coi bằng.' },
  { label: '{ tags: ["a", "b"] } hai bản', a: () => ({ tags: ['a', 'b'] }), b: () => ({ tags: ['a', 'b'] }), note: 'Hai object khác danh tính, cùng nội dung.' },
  { label: 'Set { {id: 1} } hai bản', a: () => new Set([{ id: 1 }]), b: () => new Set([{ id: 1 }]), note: 'Phần tử object trong Set phải tìm sâu, không dùng has().' },
  { label: 'Map a→1 và Map a→2', a: () => new Map([['a', 1]]), b: () => new Map([['a', 2]]), note: 'Bản gốc không có nhánh Map nên mọi Map đều "bằng".' },
  { label: 'Ngày 2026 và ngày 2027', a: () => new Date('2026-01-01'), b: () => new Date('2027-01-01'), note: 'Bản gốc không đọc giờ của Date.' },
  { label: '{ x: NaN } hai bản', a: () => ({ x: NaN }), b: () => ({ x: NaN }), note: 'NaN !== NaN, nên bản gốc thấy khác.' },
  { label: '{ constructor: Object } và { x: 1 }', a: () => ({ constructor: Object }), b: () => ({ x: 1 }), note: 'Toán tử in thấy khoá kế thừa constructor ở object bên kia.' },
  // eslint-disable-next-line no-sparse-arrays
  { label: '[ , 1] và [5, 1]', a: () => [, 1], b: () => [5, 1], note: 'Mảng thưa: every() bỏ qua ô trống, nên bản gốc không bao giờ so ô 0.' },
  { label: '[1, 1, 2] và [1, 2, 2]', a: () => [1, 1, 2], b: () => [1, 2, 2], note: 'Kiểu tập hợp vẫn đếm số lần xuất hiện.' },
];

const yes = (v: boolean) => (v ? 'bằng' : 'khác');

export default function DeepEqualDemo() {
  const [legacy, setLegacy] = useState(false);
  const [pick, setPick] = useState(0);
  const rows = CASES.map((c) => ({ c, eq: deepEquals(c.a(), c.b(), { legacy }), cmp: deepCompare(c.a(), c.b(), { legacy }), fixedEq: deepEquals(c.a(), c.b()), fixedCmp: deepCompare(c.a(), c.b()) }));
  const differ = rows.filter((r) => r.eq !== r.fixedEq || r.cmp !== r.fixedCmp).length;
  const cur = rows[pick];
  return (
    <div className='page'>
      <p className='hint'>
        Hai hàm so sâu: deepEquals so mảng theo vị trí, deepCompare so mảng như tập hợp có đếm và đòi cùng constructor. Bật lỗi gốc để xem những cặp mà bản gốc
        trả lời sai.
      </p>
      <div className='toolbar'>
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy((v) => !v)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div className='stats'>
        <Stat label='Cặp thử' value={rows.length} />
        <Stat label='Khác bản sửa' value={legacy ? differ : 0} />
      </div>
      <div className='grid'>
        {rows.map((r, i) => (
          <button key={r.c.label} className={'card' + (i === pick ? ' active' : '')} onClick={() => setPick(i)} style={{ textAlign: 'left' }}>
            <strong>{r.c.label}</strong>
            <div className='muted'>
              deepEquals: {yes(r.eq)} · deepCompare: {yes(r.cmp)}
              {legacy && (r.eq !== r.fixedEq || r.cmp !== r.fixedCmp) ? ' · sai' : ''}
            </div>
          </button>
        ))}
      </div>
      <p className='hint'>
        <strong>{cur.c.label}:</strong> {cur.c.note} Bản sửa: deepEquals {yes(cur.fixedEq)}, deepCompare {yes(cur.fixedCmp)}.
      </p>
    </div>
  );
}
