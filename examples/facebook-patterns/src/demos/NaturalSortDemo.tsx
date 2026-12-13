import { useMemo, useState } from 'react';
import { collatorCompare, legacyCompare, memoizeLikeLegacy, naturalCompare } from '../lib/naturalSort';
import { Stat } from './shared';
import './NaturalSortDemo.css';

const DEFAULT = ['Ad 10', 'Ad 2', 'Ad 1', 'ad 3', 'Ad 02', 'Ad 2b', 'Ad 1.10', 'Ad 1.9', 'Đơn 9007199254740993', 'Đơn 9007199254740992', 'Chiến dịch Tết 2025', 'Chiến dịch Tết 2024'].join('\n');

export default function NaturalSortDemo() {
  const [text, setText] = useState(DEFAULT);
  const names = useMemo(() => text.split('\n').filter((x, i, a) => x !== '' || i < a.length - 1), [text]);
  const cols = useMemo(() => {
    const coll = collatorCompare('vi');
    return [
      { title: 'sort() mặc định', list: [...names].sort() },
      { title: 'Như bản gốc', list: [...names].sort(legacyCompare) },
      { title: 'Bản viết lại', list: [...names].sort((a, b) => naturalCompare(a, b)) },
      { title: 'Intl.Collator numeric', list: [...names].sort(coll) },
    ];
  }, [names]);

  return (
    <div className='page ns-demo'>
      <h1>Sắp xếp tự nhiên: Ad 2 trước Ad 10</h1>
      <p className='hint'>Mỗi dòng là một tên. Chuỗi được cắt thành đoạn số và đoạn chữ, so từng cặp đoạn. Sửa danh sách để xem bốn cách sắp khác nhau ở đâu.</p>
      <div className='split'>
        <div>
          <div className='ns-cols'>
            {cols.map((c) => (
              <div key={c.title} className='ns-col'>
                <h3>{c.title}</h3>
                <ol>
                  {c.list.map((x, i) => (
                    <li key={i}>{x === '' ? <span className='muted'>(rỗng)</span> : x}</li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
          <CacheBox />
        </div>
        <div className='sticky'>
          <textarea className='ns-input' rows={14} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
      </div>
    </div>
  );
}

function CacheBox() {
  const [size, setSize] = useState<number | null>(null);
  const [sorts, setSorts] = useState(0);
  const memo = useMemo(() => memoizeLikeLegacy(legacyCompare), []);
  const collision = useMemo(() => {
    const m = memoizeLikeLegacy(legacyCompare);
    const first = m('b"."a', 'c');
    const second = m('b', 'a"."c');
    return { first, second, truth: legacyCompare('b', 'a"."c') };
  }, []);

  function sortMore() {
    // mỗi lần: 500 tên mới (đổi tên, thêm chiến dịch), sắp lại
    const base = sorts * 500;
    const list = Array.from({ length: 2000 }, (_, i) => `Campaign ${(i * 7919 + base) % 5000}`);
    list.sort(memo);
    setSorts((x) => x + 1);
    setSize(memo.size());
  }

  return (
    <div className='ns-cache'>
      <h3>Bộ nhớ đệm của bản gốc</h3>
      <div className='toolbar'>
        <button className='btn' onClick={sortMore}>
          Đổi một phần danh sách rồi sắp lại 2000 tên
        </button>
      </div>
      <div className='stats'>
        <Stat label='lần sắp' value={sorts} />
        <Stat label='cặp đang giữ trong cache' value={size ?? 0} />
      </div>
      <p className='hint'>
        Khoá ghép chuỗi bị trùng: so ('b"."a', 'c') trước, rồi ('b', 'a"."c') nhận lại kết quả cũ <b>{collision.second}</b>, trong khi đúng ra là <b>{collision.truth}</b>.
      </p>
    </div>
  );
}
