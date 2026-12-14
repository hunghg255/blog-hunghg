import { useMemo, useState } from 'react';
import {
  buildIndex,
  cpString,
  initialCategories,
  pushRecent,
  search,
  selectCategory,
  type Category,
  type Codepoints,
  type SynonymIndex,
} from '../lib/emojiSearch';
import { Log, Stat, useLog } from './shared';

const e = (cp: number | number[], ...synonyms: string[]) => ({ codepoint: Array.isArray(cp) ? cp : [cp], synonyms });
const CATEGORIES: Category[] = [
  {
    name: 'Mặt cười',
    emoji: [
      e(0x1f600, 'grinning', 'smile', 'happy'),
      e(0x1f604, 'smile', 'smiling eyes'),
      e(0x1f60a, 'blush', 'smiling'),
      e(0x1f639, 'joy cat', 'cat', 'laugh'),
      e(0x1f63a, 'smiley cat', 'cat', 'smile'),
    ],
  },
  {
    name: 'Động vật',
    emoji: [e(0x1f408, 'cat', 'kitten'), e(0x1f415, 'dog', 'puppy'), e(0x1f42d, 'mouse face', 'mouse'), e(0x1f98a, 'fox', 'clever')],
  },
  {
    name: 'Đồ vật',
    emoji: [
      e(0x1f3d7, 'construction', 'constructor', 'crane'),
      e(0x1f4f7, 'camera', 'photo'),
      e(0x1f3b8, 'guitar', 'music'),
      e([0x2764, 0xfe0f], 'heart', 'love'),
    ],
  },
  { name: 'Cờ', emoji: [e([0x1f1fb, 0x1f1f3], 'vietnam', 'flag')] },
];

/** Chỉ mục không có hậu tố: "constructor" đụng vào Object.prototype.constructor. */
function buildIndexNaive(categories: Category[]): SynonymIndex {
  const idx: SynonymIndex = {};
  for (const c of categories) for (const em of c.emoji) for (const s of em.synonyms ?? []) (idx[s.toLowerCase()] ??= []).push(em.codepoint);
  return idx;
}

const PRESETS = ['smi', 'cat', 'con', 'le@', 'mo'];

export default function EmojiSearchDemo() {
  const { lines, add, clear } = useLog(30);
  const [query, setQuery] = useState('smi');
  const [legacy, setLegacy] = useState(false);
  const [recent, setRecent] = useState<Codepoints[]>([]);
  const index = useMemo(() => buildIndex(CATEGORIES), []);
  const [loaded, setLoaded] = useState(() => initialCategories(CATEGORIES, 4, 2));
  const results = search(index, query, { legacyKeys: legacy });

  return (
    <div className='page'>
      <p className='hint'>
        Gõ từ khoá (từ 3 ký tự). Kết quả xếp: khớp nguyên từ, khớp đầu từ, rồi từ ngắn hơn. Bấm một emoji để đưa vào "Gần đây". Bật lỗi
        gốc để thấy từ khoá còn dính hậu tố <code>@@</code> và <code>le@</code> khớp vào chính hậu tố.
      </p>
      <div className='toolbar'>
        <input value={query} onChange={(ev) => setQuery(ev.target.value)} aria-label='Từ khoá emoji' />
        {PRESETS.map((p) => (
          <button key={p} className={'btn' + (p === query ? ' active' : '')} onClick={() => setQuery(p)}>
            {p}
          </button>
        ))}
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy(!legacy)}>
          {legacy ? 'Đang giữ lỗi gốc' : 'Đã sửa lỗi gốc'}
        </button>
      </div>
      <div className='card'>
        {results.length === 0 ? (
          <span className='muted'>{query.trim().length < 3 ? 'Chưa đủ 3 ký tự.' : 'Không có kết quả.'}</span>
        ) : (
          results.map((r) => (
            <button
              key={r.codepoint.join('_')}
              className='btn'
              title={r.keyword}
              onClick={() => {
                setRecent((list) => pushRecent(list, r.codepoint, 5));
                add(`chọn ${cpString(r.codepoint)} (từ khoá "${r.keyword}")`, 'ok');
              }}
            >
              {cpString(r.codepoint)} <span className='muted'>{r.keyword}</span>
            </button>
          ))
        )}
      </div>
      <div className='toolbar'>
        {CATEGORIES.map((c, i) => (
          <button
            key={c.name}
            className={'btn' + (loaded.includes(i) ? ' active' : '')}
            onClick={() => {
              setLoaded((l) => selectCategory(l, i));
              add(`chọn danh mục ${c.name}`, 'muted');
            }}
          >
            {c.name}
          </button>
        ))}
        <button
          className='btn'
          onClick={() => {
            try {
              buildIndexNaive(CATEGORIES);
              add('chỉ mục không hậu tố dựng được', 'ok');
            } catch (err) {
              add(`chỉ mục không hậu tố hỏng: ${(err as Error).message}`, 'err');
            }
          }}
        >
          Dựng chỉ mục không hậu tố
        </button>
        <button className='btn' onClick={clear}>Xoá nhật ký</button>
      </div>
      <div className='stats'>
        <Stat label='Gần đây' value={recent.map(cpString).join(' ') || '-'} />
        <Stat label='Danh mục đã nạp (lưới 4×2)' value={loaded.map((i) => CATEGORIES[i].name).join(', ')} />
        <Stat label='Khoá trong chỉ mục' value={Object.keys(index).length} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
