import { useEffect, useRef, useState } from 'react';
import { PrefixCommit } from '../lib/tgPrefixCommit';
import { Log, Stat, useLog } from './shared';
import './TgPrefixCommitDemo.css';

const TOTAL = 60;

export default function TgPrefixCommitDemo() {
  const [done, setDone] = useState<Set<number>>(new Set());
  const [started, setStarted] = useState(0);
  const [saved, setSaved] = useState(0);
  const [running, setRunning] = useState(false);
  const commit = useRef(new PrefixCommit(0));
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const { lines, add } = useLog(6);
  const stop = () => {
    timers.current.forEach(clearTimeout);
    timers.current.clear();
  };
  useEffect(() => stop, []);

  const begin = (from: number) => {
    stop();
    commit.current = new PrefixCommit(from);
    setDone(new Set(Array.from({ length: from }, (_, i) => i + 1)));
    setStarted(from);
    setSaved(from);
    setRunning(true);
    for (let mark = from + 1; mark <= TOTAL; mark++) {
      const startAt = (mark - from) * 70;
      const later = (ms: number, run: () => void) => {
        const timer = setTimeout(() => {
          timers.current.delete(timer);
          run();
        }, ms);
        timers.current.add(timer);
      };
      later(startAt, () => {
        setStarted(mark);
        const token = commit.current.add(mark);
        later(80 + Math.random() ** 3 * 2200, () => {
          setDone((old) => new Set(old).add(mark));
          if (commit.current.finish(token)) setSaved(commit.current.committed);
          if (commit.current.committed === TOTAL) setRunning(false);
        });
      });
    }
  };

  const highest = Math.max(0, ...done);
  const crash = () => {
    stop();
    setRunning(false);
    const lost = Array.from({ length: highest }, (_, i) => i + 1).filter((mark) => !done.has(mark));
    add(`tắt ở giữa: lưu số lớn nhất (${highest}) thì mất hẳn ${lost.length} tin${lost.length ? `: ${lost.slice(0, 6).join(', ')}${lost.length > 6 ? '…' : ''}` : ''}`, lost.length ? 'err' : 'ok');
    const again = [...done].filter((mark) => mark > saved).length;
    add(`lưu mốc liền mạch (${saved}) thì không mất tin nào, chỉ làm lại ${again} tin`, 'ok');
  };

  return (
    <div className='page'>
      <h1>Mốc chỉ tiến khi phía trước đã xong</h1>
      <p className='hint'>60 tin tới lần lượt, mỗi tin ghi xong sau một khoảng ngẫu nhiên. Bấm Tắt máy lúc đang chạy dở.</p>
      <div className='toolbar'>
        <button className='primary' onClick={() => begin(0)} disabled={running}>
          Chạy từ đầu
        </button>
        <button onClick={crash} disabled={!running}>
          Tắt máy
        </button>
        <button onClick={() => begin(saved)} disabled={running || !saved || saved === TOTAL}>
          Mở lại từ mốc {saved}
        </button>
      </div>
      <div className='tgpc'>
        {Array.from({ length: TOTAL }, (_, i) => i + 1).map((mark) => (
          <i key={mark} data-state={mark <= saved ? 'saved' : done.has(mark) ? 'done' : mark <= started ? 'busy' : ''}>
            {mark}
          </i>
        ))}
      </div>
      <div className='stats'>
        <Stat label='mốc liền mạch, được lưu' value={saved} />
        <Stat label='số lớn nhất đã xong' value={highest} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
