import { useState, type MouseEvent } from 'react';
import { NODE_TYPES, compareSizes, encodeNode, encodePath, parsePath, withTrackingCode, type TrackingNode } from '../lib/trackingNodes';
import { Stat } from './shared';

const NAME: Record<number, string> = Object.fromEntries(Object.entries(NODE_TYPES).map(([k, v]) => [v, k]));
const nameOf = (t: number) => NAME[t] ?? `node ${t}`;

/** Gắn mã một nút lên phần tử. Index tính từ 1. */
const tn = (type: number, index?: number) => ({ 'data-tn': encodeNode(type, index) });

export default function TrackingNodesDemo() {
  const [path, setPath] = useState<TrackingNode[]>([]);
  const [code, setCode] = useState('');
  const [manual, setManual] = useState('E2]-y#41;');
  const [storyIndex, setStoryIndex] = useState(3);

  // Demo tự chọn cách ghép: đi từ phần tử được bấm ra ngoài, nối mã của từng tầng.
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    let el = e.target as HTMLElement | null;
    let s = '';
    while (el && el !== e.currentTarget) {
      if (el.dataset.tn) s += el.dataset.tn;
      el = el.parentElement;
    }
    setCode(s);
    setPath(parsePath(s) ?? []);
  };

  const sizes = compareSizes(path);
  const parsed = parsePath(manual);
  const ft = withTrackingCode('{"qid":"6012","mf_story_key":"8812"}', NODE_TYPES.PHOTO, 2);

  return (
    <div className='page'>
      <p className='hint'>
        Bấm vào bất kỳ phần nào của bài đăng giả. Mỗi tầng mang một mã 1 đến 4 ký tự; demo nối mã từ chỗ bấm ra ngoài thành một chuỗi, rồi giải ngược lại.
      </p>
      <div className='toolbar'>
        <label>
          Bài con thứ mấy trong bài gộp (ATTACHED_STORY):{' '}
          <input type='number' min={1} max={100} value={storyIndex} onChange={(e) => setStoryIndex(Math.max(1, Math.min(100, Number(e.target.value) || 1)))} />
        </label>
      </div>
      <div className='card' onClick={onClick} {...tn(NODE_TYPES.ATTACHED_STORY, storyIndex)} style={{ cursor: 'pointer', userSelect: 'none' }}>
        <div className='toolbar'>
          <span className='badge' {...tn(NODE_TYPES.ACTOR_PHOTO)}>
            ảnh đại diện
          </span>
          <b {...tn(NODE_TYPES.USER_NAME)}>Lan Nguyễn</b>
          <span className='muted' {...tn(NODE_TYPES.HEADLINE)}>
            đã thêm 3 ảnh
          </span>
        </div>
        <div className='grid' {...tn(NODE_TYPES.ATTACHMENT)}>
          {[1, 2, 3].map((i) => (
            <div key={i} className='card' {...tn(NODE_TYPES.PHOTO, i)}>
              Ảnh {i}
            </div>
          ))}
        </div>
        <div className='toolbar' {...tn(NODE_TYPES.UFI)}>
          <button className='btn' {...tn(NODE_TYPES.LIKE_LINK)}>
            Thích
          </button>
          <button className='btn' {...tn(NODE_TYPES.COMMENT_LINK)}>
            Bình luận
          </button>
          <button className='btn' {...tn(NODE_TYPES.SHARE_LINK)}>
            Chia sẻ
          </button>
        </div>
        {[1, 2, 12].map((i) => (
          <div key={i} className='muted' {...tn(NODE_TYPES.COMMENT, i)}>
            Bình luận thứ {i} <span {...tn(NODE_TYPES.SEE_MORE)}>· Xem thêm</span>
          </div>
        ))}
      </div>
      <div className='stats'>
        <Stat label='Chuỗi tn' value={<code>{code || '—'}</code>} />
        <Stat label='Byte dạng gọn' value={sizes.compact} />
        <Stat label='Byte nếu viết JSON' value={sizes.json} />
      </div>
      <div className='log'>
        {path.length === 0 && <div className='muted'>Chưa bấm gì.</div>}
        {path.map((n, i) => (
          <div key={i}>
            <code>{encodeNode(n.type, n.index)}</code> → {nameOf(n.type)} ({n.type}){n.index ? `, thứ ${n.index}` : ''}
          </div>
        ))}
      </div>
      <h3>Giải một chuỗi bất kỳ</h3>
      <div className='toolbar'>
        <input value={manual} onChange={(e) => setManual(e.target.value)} style={{ minWidth: 220 }} />
        <span className={parsed ? 'ok' : 'err'}>
          {parsed ? parsed.map((n) => `${nameOf(n.type)}${n.index ? '#' + n.index : ''}`).join(' › ') || '(rỗng)' : 'Chuỗi hỏng, trả về null'}
        </span>
      </div>
      <p className='muted'>
        Cập nhật data-ft: <code>{ft}</code>
      </p>
      <p className='muted'>Mã gọn của cả đường dẫn đang chọn: {encodePath(path) || '—'}</p>
    </div>
  );
}
