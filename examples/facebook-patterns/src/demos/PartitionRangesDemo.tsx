import { useState } from 'react';
import { brokenRanges, cpLength, partitionTextAndRanges, splitByLimit, type TextRange } from '../lib/partitionRanges';
import { Stat } from './shared';

type R = TextRange & { kind: string };
const TEXT = 'Chúc mừng @An và @Lan 🎉 vào nhóm #Frontend, xem lịch ở fb.me/lich nhé';
const at = (s: string) => cpLength(TEXT.slice(0, TEXT.indexOf(s)));
// "@Lan" đứng trước nhóm "@An và @Lan" trong danh sách: nhóm chứa @Lan, hai range chồng nhau.
const RANGES: R[] = [
  { offset: at('@Lan'), length: 4, kind: 'mention' },
  { offset: at('@An'), length: cpLength('@An và @Lan'), kind: 'nhóm' },
  { offset: at('#Frontend'), length: 9, kind: 'hashtag' },
  { offset: at('fb.me'), length: 10, kind: 'link' },
];
const chars = Array.from(TEXT);

function Painted({ text, ranges }: { text: string; ranges: R[] }) {
  const cs = Array.from(text);
  return (
    <span>
      {cs.map((c, i) => {
        const inside = ranges.filter((r) => i >= r.offset && i < r.offset + r.length);
        return (
          <span key={i} style={{ background: inside.length ? `rgba(24,119,242,${0.25 * inside.length})` : undefined }}>
            {c}
          </span>
        );
      })}
    </span>
  );
}

export default function PartitionRangesDemo() {
  const [cut, setCut] = useState(19);
  const [legacy, setLegacy] = useState(false);
  const [limit, setLimit] = useState<number | null>(null);
  const p = partitionTextAndRanges(TEXT, RANGES, cut, { legacySingleSnap: legacy });
  const broken = brokenRanges(RANGES, p.cut);
  const parts = limit ? splitByLimit(TEXT, RANGES, limit) : [];
  return (
    <div className='page'>
      <p className='hint'>
        Kéo vị trí cắt (tính theo code point, emoji là một). Chỗ cắt nằm trong một range thì lùi về đầu range. Thử đặt chỗ cắt ở giữa "@Lan" (khoảng 18 tới
        20): bản gốc chỉ lùi một lần về "@Lan" và cắt đôi range nhóm.
      </p>
      <div className='toolbar'>
        <input type='range' min={0} max={chars.length} value={cut} onChange={(e) => setCut(+e.target.value)} style={{ flex: 1 }} aria-label='Vị trí cắt' />
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy((v) => !v)}>
          {legacy ? 'Đang dùng lỗi gốc' : 'Bật lỗi gốc'}
        </button>
      </div>
      <div className='stats'>
        <Stat label='Muốn cắt tại' value={cut} />
        <Stat label='Cắt thật tại' value={p.cut} />
        <Stat label='Range bị cắt đôi' value={broken.length} />
      </div>
      <div className='card'>
        <div className='muted'>Phần trước ({p.before.ranges.length} range)</div>
        <Painted text={p.before.text} ranges={p.before.ranges} />
      </div>
      <div className='card'>
        <div className='muted'>Phần sau ({p.after.ranges.length} range, offset đã dời về 0)</div>
        <Painted text={p.after.text} ranges={p.after.ranges} />
      </div>
      <div className='toolbar'>
        {[12, 20, 30].map((n) => (
          <button key={n} className={'btn' + (limit === n ? ' active' : '')} onClick={() => setLimit(limit === n ? null : n)}>
            Chia mỗi phần tối đa {n} ký tự
          </button>
        ))}
      </div>
      {parts.map((part, i) => (
        <div key={i} className='card'>
          <span className='muted'>
            Phần {i + 1}, {cpLength(part.text)} ký tự:{' '}
          </span>
          <Painted text={part.text} ranges={part.ranges} />
        </div>
      ))}
    </div>
  );
}
