import { useState, type ReactNode } from 'react';
import { findLinks, findLinksByRegex, findMentions } from '../lib/tgLinkScan';
import { Bars, timed, useRun, type Bar } from './tgPerf';
import './TgLinkScanDemo.css';

const SAMPLE = 'Chào @hunghg, bài mới ở https://blog.hunghg.me/blogs?page=2, bạn xem giúp nhé. Mail mình là lan@example.com. Giá 3.14 tỉ, v2.5 rồi... (telegram.org)';
const FILLER = 'hôm nay trời đẹp quá mình đi chơi nhé bạn có rảnh không để mình đặt chỗ trước cho chắc ăn. ';
const CASES = {
  chat: { label: '5.000 tin nhắn', texts: Array.from({ length: 5000 }, (_, i) => FILLER.slice(i % 40) + (i % 20 ? '' : `xem https://blog.hunghg.me/blogs/${i} nhé`)) },
  solid: { label: '1 tin, 20.000 chữ không có dấu cách', texts: ['a'.repeat(20000)] },
};
type Case = keyof typeof CASES;

function highlight(text: string) {
  const parts = [...findLinks(text).map((f) => ({ ...f, kind: 'link' })), ...findMentions(text).map((f) => ({ ...f, kind: 'mention' }))].sort((a, b) => a.start - b.start);
  const out: ReactNode[] = [];
  let at = 0;
  for (const { start, end, kind } of parts) {
    out.push(text.slice(at, start), <mark key={start} className={kind}>{text.slice(start, end)}</mark>);
    at = end;
  }
  return [...out, text.slice(at)];
}

export default function TgLinkScanDemo() {
  const [text, setText] = useState(SAMPLE);
  const [which, setWhich] = useState<Case>('chat');
  const [bars, setBars] = useState<Bar[]>();
  const { busy, button } = useRun(async () => {
    const { texts } = CASES[which];
    setBars([
      { label: 'nhảy tới dấu chấm', value: timed(() => texts.forEach(findLinks)), tone: 'ok' },
      { label: 'regex thử mọi chữ', value: timed(() => texts.forEach(findLinksByRegex), 3), tone: 'err' },
    ]);
  });
  return (
    <div className='page'>
      <h1>Tìm link: bắt đầu từ dấu chấm</h1>
      <p className='hint'>Gõ thử. Phần tô màu là những gì bộ quét tìm thấy.</p>
      <textarea className='tgls' aria-label='Văn bản' rows={4} value={text} onChange={(e) => setText(e.target.value)} />
      <div className='card tgls-out'>{highlight(text)}</div>
      <div className='toolbar'>
        <select aria-label='Dữ liệu đo' value={which} disabled={busy} onChange={(e) => setWhich(e.target.value as Case)}>
          {Object.entries(CASES).map(([key, { label }]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        {button()}
      </div>
      {bars && <Bars bars={bars} />}
    </div>
  );
}
