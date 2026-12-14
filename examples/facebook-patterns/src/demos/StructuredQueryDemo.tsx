import { useMemo, useRef, useState } from 'react';
import { Fragment, StructuredQuery, textFragment } from '../lib/structuredQuery';
import { Stat, useLog, Log } from './shared';

const ENTITIES = [
  { text: 'Lan', type: 'ent:user', uid: 101, label: 'Lan (người)' },
  { text: 'Lan', type: 'ent:page', uid: 202, label: 'Lan (Page quán cà phê)' },
  { text: 'Huế', type: 'ent:place', uid: 303, label: 'Huế (địa điểm)' },
  { text: 'ảnh', type: 'keyword:photos', uid: null, label: 'ảnh (từ khoá)' },
  { text: 'שלום', type: 'ent:page', uid: 404, label: 'שלום (Page chữ Hebrew)' },
];

/** kết quả giả cho một khoá cache */
function fakeResults(q: StructuredQuery): string {
  const ents = q.fragments.filter((f) => f.uid).map((f) => `${f.text}#${f.uid}`);
  return ents.length ? `kết quả cho ${ents.join(', ')}` : `kết quả chữ "${q.toString().trim()}"`;
}

export default function StructuredQueryDemo() {
  const [frags, setFrags] = useState<Fragment[]>([textFragment('ảnh của ')]);
  const [typed, setTyped] = useState('');
  const [withUid, setWithUid] = useState(false);
  const cache = useRef(new Map<string, string>());
  const [, force] = useState(0);
  const { lines, add } = useLog();

  const q = useMemo(() => new StructuredQuery(frags), [frags]);
  const trimmed = q.trim();
  const ent = q.matchType('ent');

  const addText = () => {
    if (!typed) return;
    setFrags((f) => [...f, textFragment(typed)]);
    setTyped('');
  };
  const addEntity = (e: (typeof ENTITIES)[number]) => setFrags((f) => [...new StructuredQuery(f).pad().fragments, new Fragment(e)]);

  const search = () => {
    const key = trimmed.hash({ withUid });
    const hit = cache.current.get(key);
    if (hit) {
      const fresh = fakeResults(trimmed);
      add(`Cache trúng khoá ${JSON.stringify(key)}: ${hit}${hit !== fresh ? ` (đúng ra phải là: ${fresh})` : ''}`, hit !== fresh ? 'err' : 'ok');
    } else {
      const r = fakeResults(trimmed);
      cache.current.set(key, r);
      add(`Cache trượt, gọi máy chủ, lưu khoá ${JSON.stringify(key)}`, 'muted');
    }
    force((n) => n + 1);
  };

  return (
    <div className='page'>
      <p className='hint'>
        Câu tìm kiếm là một dãy mảnh: chữ gõ tay, và thực thể đã chọn từ gợi ý (có kiểu phân tầng và uid). Ghép "ảnh của" với Lan (người), bấm Tìm; rồi xoá, ghép với Lan (Page) và
        Tìm lại: khoá cache của bản gốc chỉ giữ tầng kiểu đầu và chữ, nên hai thực thể khác nhau trùng khoá. Bật "khoá có uid" để sửa.
      </p>
      <div className='toolbar'>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder='gõ chữ rồi Thêm' onKeyDown={(e) => e.key === 'Enter' && addText()} />
        <button className='btn' onClick={addText}>
          Thêm chữ
        </button>
        {ENTITIES.map((e) => (
          <button key={e.label} className='btn' onClick={() => addEntity(e)}>
            + {e.label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={() => setFrags([...q.pad().fragments])}>
          pad()
        </button>
        <button className='btn' onClick={() => setFrags([...q.trim().fragments])}>
          trim()
        </button>
        <button className='btn' onClick={() => setFrags((f) => f.slice(0, -1))}>
          Xoá mảnh cuối
        </button>
        <button className='btn' onClick={() => setFrags([textFragment('ảnh của ')])}>
          Làm lại
        </button>
        <label className='switch'>
          <input type='checkbox' checked={withUid} onChange={(e) => setWithUid(e.target.checked)} /> Khoá có uid
        </label>
        <button className='btn primary' onClick={search}>
          Tìm
        </button>
      </div>
      <div className='toolbar' style={{ gap: 4, flexWrap: 'wrap' }}>
        {frags.map((f, i) => (
          <span key={i} className={f.uid ? 'badge' : 'card'} style={{ padding: '2px 6px', whiteSpace: 'pre' }} title={f.type ?? ''}>
            {JSON.stringify(f.text)} <small className='muted'>{f.type}{f.uid ? ` #${f.uid}` : ''}</small>
          </span>
        ))}
      </div>
      <div className='stats'>
        <Stat label='toString()' value={JSON.stringify(q.toString())} />
        <Stat label='hash() sau trim' value={JSON.stringify(trimmed.hash({ withUid }))} />
        <Stat label='matchType("ent")' value={ent ? `${ent.text} (${ent.type})` : 'null'} />
        <Stat label='endsOnType("ent")' value={String(q.endsOnType('ent'))} />
        <Stat label='hasType("ent","place")' value={String(q.hasType('ent', 'place'))} />
        <Stat label='hasRTL()' value={String(q.hasRTL())} />
        <Stat label='Khoá trong cache' value={cache.current.size} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
