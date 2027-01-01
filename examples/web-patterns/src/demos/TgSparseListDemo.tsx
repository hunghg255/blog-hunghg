import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SparseList, visibleRange, type Landmark } from '../lib/tgSparseList';
import { sleep, Stat } from './shared';
import { num } from './tgPerf';
import './TgSparseListDemo.css';

const COUNT = 120_000;
const COLUMNS = 6;
const HEIGHT = 380;
const DAY = 86_400_000;
const NEWEST = Date.UTC(2027, 0, 1);

/** Ảnh thứ i chụp ngày nào: càng về trước chụp càng thưa. */
const dateOf = (i: number) => NEWEST - ((i / COUNT) ** 1.6 * 10 * 365 + (i / COUNT) * 40) * DAY;
const landmarks: Landmark[] = Array.from({ length: 401 }, (_, i) => Math.min(COUNT - 1, Math.round((i / 400) * COUNT))).map((index) => ({ index, date: dateOf(index) }));

interface Photo {
  date: number;
  hue: number;
}
async function fetchPhotos(from: number, to: number): Promise<Photo[]> {
  await sleep(120); // mạng giả lập
  return Array.from({ length: to - from }, (_, i) => ({ date: dateOf(from + i), hue: ((from + i) * 47) % 360 }));
}

const monthOf = new Intl.DateTimeFormat('vi-VN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export default function TgSparseListDemo() {
  const list = useMemo(() => new SparseList(COUNT, landmarks, fetchPhotos), []);
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, width: 600 });
  const [, redraw] = useState(0);

  const cell = view.width / COLUMNS;
  const rangeNow = useCallback((): [number, number] => {
    const el = box.current!;
    return visibleRange(el.scrollTop, HEIGHT, el.clientWidth / COLUMNS, COLUMNS, COUNT);
  }, []);

  useEffect(() => {
    list.onChange = () => redraw((n) => n + 1);
    const el = box.current!;
    const sync = () => {
      setView({ top: el.scrollTop, width: el.clientWidth });
      void list.need(rangeNow);
    };
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    el.addEventListener('scroll', sync, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', sync);
    };
  }, [list, rangeNow]);

  const [from, to] = visibleRange(view.top, HEIGHT, cell, COLUMNS, COUNT);
  const jump = (fraction: number) => box.current!.scrollTo({ top: fraction * (Math.ceil(COUNT / COLUMNS) * cell - HEIGHT) });
  const pagesToHere = Math.ceil(to / 90);

  return (
    <div className='page'>
      <h1>Thư viện {num(COUNT)} ảnh</h1>
      <p className='hint'>Kéo thanh cuộn thật nhanh, hoặc bấm nhảy. Ô xám là chỗ chưa tải. Mỗi yêu cầu lấy 90 ảnh, mạng giả lập 120 ms.</p>
      <div className='toolbar'>
        {[0, 0.25, 0.5, 0.75, 1].map((fraction) => (
          <button key={fraction} onClick={() => jump(fraction)}>
            {monthOf.format(dateOf(fraction * (COUNT - 1)))}
          </button>
        ))}
      </div>
      <div className='tgsl-wrap'>
        <b className='tgsl-date'>{monthOf.format(list.dateAt(from))}</b>
        <div className='tgsl' ref={box} style={{ height: HEIGHT }}>
          <div style={{ height: Math.ceil(COUNT / COLUMNS) * cell }}>
            {Array.from({ length: to - from }, (_, i) => {
              const index = from + i;
              const photo = list.at(index);
              return (
                <i
                  key={index}
                  style={{
                    width: cell - 2,
                    height: cell - 2,
                    transform: `translate(${(index % COLUMNS) * cell}px, ${Math.floor(index / COLUMNS) * cell}px)`,
                    background: photo ? `linear-gradient(135deg, hsl(${photo.hue} 70% 62%), hsl(${photo.hue + 50} 65% 42%))` : undefined,
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>
      <div className='stats' style={{ marginTop: 12 }}>
        <Stat label='yêu cầu đã gửi' value={num(list.stats.requests)} />
        <Stat label='tải tuần tự tới đây cần' value={num(pagesToHere)} />
        <Stat label='ảnh đang giữ' value={num(list.stats.loaded)} />
      </div>
    </div>
  );
}
