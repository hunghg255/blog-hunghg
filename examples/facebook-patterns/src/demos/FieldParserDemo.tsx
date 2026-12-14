import { useState } from 'react';
import { createFieldParser, type Issue } from '../lib/fieldParser';
import { Stat } from './shared';

const TAB = { POSTS: 'posts', VIDEOS: 'videos', INSIGHTS: 'insights' } as const;

const PAYLOADS: { label: string; data: unknown }[] = [
  {
    label: 'Bình thường',
    data: { page: { id: '1001', pinned: true }, tabs: ['posts', 'videos'], counts: [2, 4, 7], created: 1765700000 },
  },
  { label: 'page là chuỗi id', data: { page: '1001', tabs: ['posts'], counts: [1] } },
  { label: 'page là true', data: { page: true, tabs: ['posts'], counts: [1] } },
  { label: 'Có số 0 trong counts', data: { page: { id: '1001', pinned: false }, counts: [0, 0, 3] } },
  { label: 'Tab lạ "reels"', data: { page: { id: '1001' }, tabs: ['posts', 'reels', 'insights'] } },
];

interface Row {
  field: string;
  value: string;
}

function run(data: unknown, legacy: boolean): { rows: Row[]; issues: Issue[] } {
  const issues: Issue[] = [];
  const p = createFieldParser({ legacy, onIssue: (i) => issues.push(i) });
  const rows: Row[] = [];
  const show = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : JSON.stringify(v));
  const field = (name: string, read: () => unknown) => {
    try {
      rows.push({ field: name, value: show(read()) });
    } catch (e) {
      rows.push({ field: name, value: `lỗi: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}` });
    }
  };
  field('page.id (bắt buộc)', () => p.required.id(data, ['page', 'id']));
  field('page.pinned', () => p.nullable.boolean(data, ['page', 'pinned']));
  field('tabs', () => p.nullable.array(data, ['tabs'], (x) => p.required.enumOf(x, [], TAB)));
  field('counts', () => p.nullable.array(data, ['counts'], (x) => p.required.number(x, [])));
  field('created', () => p.nullable.date(data, ['created']));
  return { rows, issues };
}

export default function FieldParserDemo() {
  const [index, setIndex] = useState(0);
  const [legacy, setLegacy] = useState(false);
  const payload = PAYLOADS[index];
  const a = run(payload.data, true);
  const b = run(payload.data, false);
  const view = legacy ? a : b;
  const differ = a.rows.filter((r, i) => r.value !== b.rows[i].value).length;

  return (
    <div className='page'>
      <p className='hint'>
        Đọc tham số điều hướng của một trang quản lý: mỗi trường có đường dẫn và kiểu. Chọn một payload để xem từng trường
        đọc ra gì.
      </p>
      <div className='toolbar'>
        {PAYLOADS.map((p, i) => (
          <button key={p.label} className={'btn' + (index === i ? ' active' : '')} onClick={() => setIndex(i)}>
            {p.label}
          </button>
        ))}
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy((v) => !v)}>
          {legacy ? 'Đang dùng bản gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div className='log'>
        <div className='muted'>{JSON.stringify(payload.data)}</div>
        {view.rows.map((r, i) => (
          <div
            key={r.field}
            className={r.value.startsWith('lỗi') ? 'err' : r.value !== (legacy ? b : a).rows[i].value ? 'warn' : undefined}
          >
            {r.field}: {r.value}
          </div>
        ))}
        {view.issues.map((i) => (
          <div key={i.path + i.message} className='muted'>
            bỏ qua {i.path}: {i.message}
          </div>
        ))}
      </div>
      <div className='stats'>
        <Stat label='Trường gốc và mới khác nhau' value={differ} />
        <Stat label='Chỗ bị bỏ qua có báo' value={view.issues.length} />
      </div>
    </div>
  );
}
