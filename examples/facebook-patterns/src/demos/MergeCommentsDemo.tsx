import { useMemo, useState } from 'react';
import { mergeByTime } from '../lib/mergeByTimestamp';
import { Stat } from './shared';

type Comment = { id: string | null; t: number | null; who: string; text: string };

// Trang 1: tải khi mở video (từ giây 0). Trang 2: tải khi người xem tua tới giây 40.
const PAGE_START: Comment[] = [
  { id: 'c1', t: 3, who: 'Lan', text: 'Mở đầu hay quá' },
  { id: 'c2', t: 12, who: 'Minh', text: 'Nhạc nền tên gì vậy?' },
  { id: 'c9', t: null, who: 'Hà', text: 'Bình luận không có giây (thiếu timestamp)' },
  { id: 'c3', t: 41, who: 'Tú', text: 'Đoạn này đỉnh' },
  { id: 'c4', t: 45, who: 'Quân', text: 'Xem lại lần ba rồi' },
];
const PAGE_SEEK: Comment[] = [
  { id: 'c3', t: 41, who: 'Tú', text: 'Đoạn này đỉnh' },
  { id: 'c5', t: 41, who: 'Vy', text: 'Cùng giây với Tú' },
  { id: 'c4', t: 45, who: 'Quân', text: 'Xem lại lần ba rồi' },
  { id: 'c6', t: 52, who: 'Nam', text: 'Cú chuyển cảnh mượt' },
  { id: 'c10', t: null, who: 'Phúc', text: 'Bình luận cuối trang, cũng thiếu giây' },
];

const fmt = (t: number | null) => (t == null ? '--:--' : `0:${String(t).padStart(2, '0')}`);

export default function MergeCommentsDemo() {
  const [legacy, setLegacy] = useState(false);
  const [noTime, setNoTime] = useState<'end' | 'drop'>('end');
  const [shuffled, setShuffled] = useState(false);

  const result = useMemo(() => {
    const b = shuffled ? [PAGE_SEEK[3], ...PAGE_SEEK.slice(0, 3), PAGE_SEEK[4]] : PAGE_SEEK;
    return mergeByTime(PAGE_START, b, { getTime: (c) => c.t, getId: (c) => c.id, legacy, noTime });
  }, [legacy, noTime, shuffled]);

  return (
    <div className='page'>
      <p className='hint'>
        Hai trang bình luận của một video: trang mở đầu và trang tải khi tua tới giây 40. Hai trang chồng nhau ở giây 41 và 45, và mỗi trang có một bình luận
        thiếu mốc giây. Trộn lại theo giây, bỏ bình luận trùng id.
      </p>
      <div className='toolbar'>
        <button className={'btn' + (noTime === 'end' ? ' active' : '')} onClick={() => setNoTime('end')}>
          Thiếu giây thì đưa xuống cuối
        </button>
        <button className={'btn' + (noTime === 'drop' ? ' active' : '')} onClick={() => setNoTime('drop')}>
          Thiếu giây thì bỏ
        </button>
        <button className={'btn' + (shuffled ? ' active' : '')} onClick={() => setShuffled(!shuffled)}>
          {shuffled ? 'Trang 2 đang lộn thứ tự' : 'Làm lộn thứ tự trang 2'}
        </button>
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy(!legacy)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div className='stats'>
        <Stat label='Sau khi trộn' value={result.items.length} />
        <Stat label='Bỏ vì trùng' value={result.duplicates} />
        <Stat label='Bỏ vì thiếu giây' value={result.droppedNoTime.length} />
        <Stat label='Chỗ lộn thứ tự' value={result.outOfOrder} />
      </div>
      <div className='log'>
        {result.items.map((c) => (
          <div key={c.id ?? c.text}>
            {fmt(c.t)} · <b>{c.who}</b>: {c.text}
          </div>
        ))}
        {result.droppedNoTime.map((c) => (
          <div key={'d' + (c.id ?? c.text)} className='muted'>
            (đã bỏ) {c.who}: {c.text}
          </div>
        ))}
      </div>
    </div>
  );
}
