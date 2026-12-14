import { useState } from 'react';
import {
  LegacyMosReader,
  MosReader,
  type Quality,
  type Rendition,
  applyAll,
  legacyRestrictions,
  restrictions,
  sampleLadder,
  shortSide,
} from '../lib/renditionFilters';
import { Stat } from './shared';

const QUALITIES: Quality[] = ['AUTO', 'HD', 'UHD'];

function ladder(withMos: boolean, descending: boolean, portrait: boolean, lowOnly: boolean): Rendition[] {
  let list = sampleLadder(withMos);
  if (lowOnly) list = list.slice(0, 2);
  if (portrait) list = list.map((r) => ({ ...r, width: r.height, height: r.width }));
  return descending ? list.slice().reverse() : list;
}

const names = (list: Rendition[]) => list.map((r) => `${r.id}${r.mosField ? ` (MOS ${r.mosField})` : ''}`).join(', ') || '(rỗng)';

export default function RenditionFiltersDemo() {
  const [quality, setQuality] = useState<Quality>('AUTO');
  const [gate, setGate] = useState(false);
  const [withMos, setWithMos] = useState(true);
  const [descending, setDescending] = useState(false);
  const [portrait, setPortrait] = useState(false);
  const [lowOnly, setLowOnly] = useState(false);
  const [upper, setUpper] = useState(0);
  const [lower, setLower] = useState(0);

  const list = ladder(withMos, descending, portrait, lowOnly);
  const t = { mosUpper: upper, mosLower: lower };
  const legacyReader = new LegacyMosReader();
  const freshReader = new MosReader();
  const notes: string[] = [];
  const oldOut = applyAll(list, legacyRestrictions(quality, t, { uhdGate: gate, reader: legacyReader }));
  const newOut = applyAll(list, restrictions(quality, t, { uhdGate: gate, reader: freshReader, onNote: (n) => notes.push(n) }));

  const toggle = (on: boolean, set: (v: boolean) => void, label: string) => (
    <button className={`btn${on ? ' active' : ''}`} onClick={() => set(!on)}>
      {label}
    </button>
  );

  return (
    <div className='page'>
      <p className='hint'>
        Danh sách rendition đi qua các giới hạn trước khi trình phát chọn bitrate. HD và UHD xét cạnh ngắn của khung hình nên video dọc vẫn tính đúng.
        Thử tắt cờ UHD, xoá dữ liệu MOS rồi bật sàn MOS, hoặc đảo thứ tự danh sách để thấy chỗ bản gốc lùi về phần tử cuối.
      </p>
      <div className='toolbar'>
        {QUALITIES.map((q) => (
          <button key={q} className={`btn${q === quality ? ' active' : ''}`} onClick={() => setQuality(q)}>
            Yêu cầu {q}
          </button>
        ))}
        {toggle(gate, setGate, 'Cờ UHD đang bật')}
      </div>
      <div className='toolbar'>
        {toggle(withMos, setWithMos, 'Có dữ liệu MOS')}
        {toggle(descending, setDescending, 'Danh sách giảm dần')}
        {toggle(portrait, setPortrait, 'Video dọc')}
        {toggle(lowOnly, setLowOnly, 'Chỉ có 360p và 480p')}
      </div>
      <div className='toolbar'>
        {[0, 70, 85, 92].map((v) => (
          <button key={`u${v}`} className={`btn${upper === v ? ' active' : ''}`} onClick={() => setUpper(v)}>
            Trần MOS {v || 'tắt'}
          </button>
        ))}
        {[0, 70, 95].map((v) => (
          <button key={`l${v}`} className={`btn${lower === v ? ' active' : ''}`} onClick={() => setLower(v)}>
            Sàn MOS {v || 'tắt'}
          </button>
        ))}
      </div>
      <div className='stats'>
        <Stat label='Rendition còn lại (gốc / mới)' value={`${oldOut.length} / ${newOut.length}`} />
        <Stat label='Cạnh ngắn lớn nhất còn lại (gốc / mới)' value={`${Math.max(0, ...oldOut.map(shortSide))} / ${Math.max(0, ...newOut.map(shortSide))}`} />
        <Stat label='Lần parse MOS (gốc / mới)' value={`${legacyReader.parses} / ${freshReader.parses}`} />
      </div>
      <div className='log'>
        <div className='muted'>Đầu vào: {names(list)}</div>
        <div className='warn'>Bản gốc: {names(oldOut)}</div>
        <div className='ok'>Bản mới: {names(newOut)}</div>
        {notes.map((n) => (
          <div key={n} className='muted'>
            Ghi chú bản mới: {n}
          </div>
        ))}
      </div>
    </div>
  );
}
