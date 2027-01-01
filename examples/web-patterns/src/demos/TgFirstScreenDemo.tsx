import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { estimateHeight, pickFirstScreen, type ChatMessage, type TextMetrics } from '../lib/tgFirstScreen';
import { Stat } from './shared';
import './TgFirstScreenDemo.css';

const VIEWPORT = 420;
const COUNT = 400;
const COST_MS = 0.6;
const TEXTS = [
  'Ok',
  'Tối nay mấy giờ vậy?',
  'Mình đang đọc lại đoạn code hôm qua, thấy chỗ cuộn danh sách vẫn còn giật khi mở chat có nhiều ảnh.',
  'Thử render trước một màn hình thôi xem sao. Phần còn lại để vài khung hình sau, lúc người dùng đã thấy tin nhắn rồi thì không ai để ý nữa đâu.\nMình thử với chat 400 tin nhé.',
];

const MESSAGES: ChatMessage[] = Array.from({ length: COUNT }, (_, id) => ({
  id,
  text: TEXTS[(id * 7) % TEXTS.length],
  photo: id % 11 === 5 ? { width: 400, height: 300 } : undefined,
}));

/** Bong bóng thật của chat app nặng hơn demo nhiều, nên cộng thêm một chút công giả lập. */
const Bubble = memo(function Bubble({ message }: { message: ChatMessage }) {
  const until = performance.now() + COST_MS;
  while (performance.now() < until);
  return (
    <div className='tgfs-bubble' data-id={message.id}>
      {message.photo && <div className='tgfs-photo' />}
      {message.text}
    </div>
  );
});

function Chat({ firstScreen, onReport }: { firstScreen: boolean; onReport: (report: { ms: number; rendered: number; gap: boolean }) => void }) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const range = useMemo(() => {
    if (!firstScreen) return { from: 0, to: COUNT - 1 };
    const context = document.createElement('canvas').getContext('2d');
    if (context) context.font = '15px system-ui';
    const metrics: TextMetrics = { lineHeight: 22, lineWidth: 300, measure: (text) => context?.measureText(text).width ?? 0 };
    return pickFirstScreen(MESSAGES, (message) => estimateHeight(message, metrics), { viewport: VIEWPORT, margin: 120 });
  }, [firstScreen]);
  const [from, setFrom] = useState(range.from);
  const startedAt = useRef(performance.now());

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    scroller.scrollTop = scroller.scrollHeight;
    const first = scroller.querySelector('.tgfs-bubble');
    onReport({
      ms: performance.now() - startedAt.current,
      rendered: range.to - range.from + 1,
      gap: !first || first.getBoundingClientRect().top > scroller.getBoundingClientRect().top,
    });
    // chỉ đo lần render đầu
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // phần còn lại: mỗi khung hình thêm một mẻ ở phía trên, giữ nguyên chỗ đang nhìn
  const anchorRef = useRef(0);
  useEffect(() => {
    if (from === 0) return;
    const raf = requestAnimationFrame(() => {
      const scroller = scrollerRef.current;
      anchorRef.current = scroller ? scroller.scrollHeight - scroller.scrollTop : 0;
      setFrom(Math.max(0, from - 20));
    });
    return () => cancelAnimationFrame(raf);
  }, [from]);
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (scroller && anchorRef.current) scroller.scrollTop = scroller.scrollHeight - anchorRef.current;
  }, [from]);

  return (
    <div ref={scrollerRef} className='tgfs-chat' style={{ height: VIEWPORT }}>
      {MESSAGES.slice(from, range.to + 1).map((message) => (
        <Bubble key={message.id} message={message} />
      ))}
    </div>
  );
}

export default function TgFirstScreenDemo() {
  const [open, setOpen] = useState<{ key: number; firstScreen: boolean }>();
  const [reports, setReports] = useState<{ all?: { ms: number; rendered: number }; first?: { ms: number; rendered: number; gap: boolean } }>({});

  return (
    <div className='page tgfs'>
      <h1>Render đúng một màn hình trước</h1>
      <p className='hint'>
        Chat {COUNT} tin. Mở bằng hai cách và so thời gian tới lúc thấy tin nhắn. Cách thứ hai ước lượng chiều cao để biết cần bao
        nhiêu tin, phần còn lại thêm dần ở phía trên.
      </p>
      <div className='toolbar'>
        <button onClick={() => setOpen({ key: Date.now(), firstScreen: false })}>Mở, render hết</button>
        <button className='primary' onClick={() => setOpen({ key: Date.now(), firstScreen: true })}>
          Mở, render một màn hình
        </button>
      </div>
      <div className='stats'>
        <Stat label='render hết' value={reports.all ? `${Math.round(reports.all.ms)}ms` : '–'} />
        <Stat label='một màn hình' value={reports.first ? `${Math.round(reports.first.ms)}ms` : '–'} />
        <Stat label='số tin của màn đầu' value={reports.first?.rendered ?? '–'} />
        <Stat label='bị hở khoảng trống?' value={reports.first ? (reports.first.gap ? 'có' : 'không') : '–'} />
      </div>
      {open && (
        <Chat
          key={open.key}
          firstScreen={open.firstScreen}
          onReport={(report) => setReports((current) => ({ ...current, [open.firstScreen ? 'first' : 'all']: report }))}
        />
      )}
    </div>
  );
}
