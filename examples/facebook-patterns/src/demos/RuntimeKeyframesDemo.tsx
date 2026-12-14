import { useEffect, useRef, useState } from 'react';
import { KeyframeAnimation, sheetRuleCount, sheetRules, type Frames } from '../lib/runtimeKeyframes';
import { Log, Stat, useLog } from './shared';
import './RuntimeKeyframesDemo.css';

const POP: Frames = {
  0: { transform: 'scale(0)', opacity: 0 },
  60: { transform: 'scale(1.25)', opacity: 1 },
  100: { transform: 'scale(1)', opacity: 1 },
};
const SLIDE: Frames = {
  0: { transform: 'translateX(0)' },
  100: { transform: 'translateX(260px)' },
};
const COLORS = ['#f97316', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'];

export default function RuntimeKeyframesDemo() {
  const [tab, setTab] = useState<'memo' | 'override' | 'restart' | 'end' | 'waapi'>('memo');
  const [rules, setRules] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setRules(sheetRuleCount()), 300);
    return () => clearInterval(t);
  }, []);
  const tabs: Array<[typeof tab, string]> = [
    ['memo', 'Ghi nhớ luật'],
    ['override', 'Hai duration, một class'],
    ['restart', 'Chạy lại'],
    ['end', 'Báo xong'],
    ['waapi', 'So với el.animate()'],
  ];
  return (
    <div className='page rk-demo'>
      <h1>Sinh @keyframes lúc chạy</h1>
      <p className='hint'>Một thẻ style dùng chung, thêm luật bằng insertRule. Animation cùng thân keyframes thì dùng chung tên. Số luật đang có trong sheet: <b>{rules}</b></p>
      <div className='toolbar'>
        {tabs.map(([id, label]) => (
          <button key={id} className={tab === id ? 'primary' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'memo' && <MemoTab />}
      {tab === 'override' && <OverrideTab />}
      {tab === 'restart' && <RestartTab />}
      {tab === 'end' && <EndTab />}
      {tab === 'waapi' && <WaapiTab />}
    </div>
  );
}

function MemoTab() {
  const [memo, setMemo] = useState(true);
  const [shuffle, setShuffle] = useState(false);
  const dots = useRef<Array<HTMLSpanElement | null>>([]);
  const anims = useRef<KeyframeAnimation[]>([]);
  const [before, setBefore] = useState<number | null>(null);
  const [after, setAfter] = useState<number | null>(null);
  const [list, setList] = useState<string[]>([]);

  const run = () => {
    anims.current.forEach((a) => a.dispose());
    const b = sheetRuleCount();
    anims.current = dots.current.map((el, i) => {
      // Đảo thứ tự thuộc tính trong mỗi mốc: memo vẫn trúng vì declarations() đã sắp xếp.
      const frames: Frames = shuffle && i % 2 ? Object.fromEntries(Object.entries(POP).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).reverse())])) : POP;
      return new KeyframeAnimation(el!, { memoize: memo }).defineKeyframes(frames).setDuration(0.6).setDelay(i * 0.03).setFillMode('both').start();
    });
    setBefore(b);
    setAfter(sheetRuleCount());
    setList(sheetRules().slice(-4));
  };
  useEffect(() => () => anims.current.forEach((a) => a.dispose()), []);

  return (
    <>
      <div className='toolbar'>
        <label>
          <input type='checkbox' checked={memo} onChange={(e) => setMemo(e.target.checked)} /> Ghi nhớ (memoize)
        </label>
        <label>
          <input type='checkbox' checked={shuffle} onChange={(e) => setShuffle(e.target.checked)} /> Đảo thứ tự thuộc tính ở ô lẻ
        </label>
        <button className='primary' onClick={run}>
          Bật 20 chấm
        </button>
      </div>
      <div className='rk-dots'>
        {Array.from({ length: 20 }, (_, i) => (
          <span key={i} ref={(el) => void (dots.current[i] = el)} className='rk-dot' style={{ background: COLORS[i % COLORS.length] }} />
        ))}
      </div>
      {after != null && (
        <div className='stats'>
          <Stat label='Luật trước khi bấm' value={before} />
          <Stat label='Luật sau khi bấm' value={after} />
          <Stat label='Luật mới chèn' value={after - (before ?? 0)} />
        </div>
      )}
      {list.length > 0 && (
        <pre className='rk-rules'>
          {list.join('\n')}
        </pre>
      )}
      <p className='hint'>Có ghi nhớ: lần đầu chèn 2 luật (một @keyframes, một class), các lần sau 0 luật. Không ghi nhớ: mỗi chấm 2 luật, mỗi lần bấm thêm 40 luật và không bao giờ xoá.</p>
    </>
  );
}

function OverrideTab() {
  const [mode, setMode] = useState<'original' | 'fixed'>('original');
  const a = useRef<HTMLDivElement>(null);
  const b = useRef<HTMLDivElement>(null);
  const anims = useRef<KeyframeAnimation[]>([]);
  const [durA, setDurA] = useState('–');
  const [durB, setDurB] = useState('–');
  const { lines, add, clear } = useLog(8);

  useEffect(() => {
    const t = setInterval(() => {
      if (a.current) setDurA(getComputedStyle(a.current).animationDuration);
      if (b.current) setDurB(getComputedStyle(b.current).animationDuration);
    }, 150);
    return () => clearInterval(t);
  }, []);
  const reset = () => {
    anims.current.forEach((x) => x.dispose());
    anims.current = [];
    clear();
  };
  useEffect(() => reset, []);

  const start = (which: 'A' | 'B') => {
    const el = which === 'A' ? a.current! : b.current!;
    const sec = which === 'A' ? 1.5 : 6;
    const anim = new KeyframeAnimation(el, { mode }).defineKeyframes(SLIDE).setDuration(sec).setIterationCount('infinite').setTimingFunction('linear').start();
    anims.current.push(anim);
    add(`${which}: duration ${sec}s, class .${el.className.split(' ').pop()}`);
  };

  return (
    <>
      <p className='hint'>Hai thanh dùng cùng keyframes, A muốn 1.5s, B muốn 6s. Bấm chạy A, rồi chạy B, xem duration thật của A.</p>
      <div className='toolbar'>
        <label>
          Cách đặt tên class{' '}
          <select
            value={mode}
            onChange={(e) => {
              reset();
              setMode(e.target.value as typeof mode);
            }}
          >
            <option value='original'>bản gốc (selector = tên animation)</option>
            <option value='fixed'>bản sửa (tên + mã băm thuộc tính)</option>
          </select>
        </label>
        <button onClick={() => start('A')}>Chạy A (1.5s)</button>
        <button onClick={() => start('B')}>Chạy B (6s)</button>
        <button onClick={reset}>Đặt lại</button>
      </div>
      <div className='rk-lane'>
        <div className='rk-bar' ref={a}>
          A
        </div>
      </div>
      <div className='rk-lane'>
        <div className='rk-bar b' ref={b}>
          B
        </div>
      </div>
      <div className='stats'>
        <Stat label='Duration thật của A' value={durA} />
        <Stat label='Duration thật của B' value={durB} />
      </div>
      <Log lines={lines} />
    </>
  );
}

function RestartTab() {
  const [skipReflow, setSkipReflow] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const anim = useRef<KeyframeAnimation | null>(null);
  const [starts, setStarts] = useState(0);
  const [clicks, setClicks] = useState(0);
  useEffect(() => {
    const el = box.current!;
    const onStart = () => setStarts((n) => n + 1);
    el.addEventListener('animationstart', onStart);
    return () => {
      el.removeEventListener('animationstart', onStart);
      anim.current?.dispose();
    };
  }, []);
  useEffect(() => {
    anim.current?.dispose();
    anim.current = new KeyframeAnimation(box.current!, { skipReflow }).defineKeyframes(POP).setDuration(0.5);
  }, [skipReflow]);
  return (
    <>
      <p className='hint'>Bấm "Chạy" sau khi animation trước đã xong. Lần đầu là start(), các lần sau là restart(): bỏ class, đọc offsetWidth, thêm class.</p>
      <div className='toolbar'>
        <label>
          <input type='checkbox' checked={skipReflow} onChange={(e) => setSkipReflow(e.target.checked)} /> Bỏ bước đọc offsetWidth
        </label>
        <button
          className='primary'
          onClick={() => {
            setClicks((n) => n + 1);
            anim.current!.start();
          }}
        >
          Chạy
        </button>
      </div>
      <div className='rk-stage'>
        <div className='rk-heart' ref={box}>
          ❤
        </div>
      </div>
      <div className='stats'>
        <Stat label='Lần bấm' value={clicks} />
        <Stat label='Lần animation thật sự chạy' value={starts} />
      </div>
      <p className='hint'>Bỏ bước đọc offsetWidth thì việc bỏ rồi thêm class xảy ra trong cùng một lần tính style, trình duyệt thấy class không đổi nên không chạy lại.</p>
    </>
  );
}

function EndTab() {
  const [mode, setMode] = useState<'original' | 'fixed'>('original');
  const parent = useRef<HTMLDivElement>(null);
  const child = useRef<HTMLSpanElement>(null);
  const anim = useRef<KeyframeAnimation | null>(null);
  const t0 = useRef(0);
  const { lines, add } = useLog(8);
  useEffect(() => () => anim.current?.dispose(), []);
  const run = () => {
    anim.current?.dispose();
    const c = child.current!;
    c.classList.remove('rk-blink');
    void c.offsetWidth;
    c.classList.add('rk-blink'); // con có animation riêng, chỉ 0.3s
    t0.current = performance.now();
    anim.current = new KeyframeAnimation(parent.current!, { mode })
      .defineKeyframes({ 0: { transform: 'translateX(0)' }, 100: { transform: 'translateX(240px)' } })
      .setDuration(2)
      .setFillMode('forwards')
      .setFinishedCallback(() => add(`Báo xong sau ${Math.round(performance.now() - t0.current)}ms (thật ra cần 2000ms)`, mode === 'original' ? 'warn' : 'ok'))
      .start();
  };
  return (
    <>
      <p className='hint'>Hộp chạy 2s, bên trong có một chấm nhấp nháy 0.3s. animationend của chấm nổi bọt lên hộp.</p>
      <div className='toolbar'>
        <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
          <option value='original'>bản gốc: nghe mọi animationend</option>
          <option value='fixed'>bản sửa: lọc target và animationName</option>
        </select>
        <button className='primary' onClick={run}>
          Chạy
        </button>
      </div>
      <div className='rk-lane tall'>
        <div className='rk-box' ref={parent}>
          Hộp <span className='rk-led' ref={child} />
        </div>
      </div>
      <Log lines={lines} />
    </>
  );
}

function WaapiTab() {
  const box = useRef<HTMLDivElement>(null);
  const { lines, add } = useLog(8);
  const run = async () => {
    const before = sheetRuleCount();
    const t = performance.now();
    const anim = box.current!.animate(
      [
        { transform: 'scale(0)', opacity: 0, offset: 0 },
        { transform: 'scale(1.25)', opacity: 1, offset: 0.6 },
        { transform: 'scale(1)', opacity: 1, offset: 1 },
      ],
      { duration: 500, easing: 'ease-out' },
    );
    await anim.finished;
    add(`Xong sau ${Math.round(performance.now() - t)}ms, sheet thêm ${sheetRuleCount() - before} luật`, 'ok');
  };
  return (
    <>
      <p className='hint'>Web Animations API: không cần thẻ style, không cần tên, chạy lại chỉ là gọi animate() lần nữa, và có Promise finished.</p>
      <div className='toolbar'>
        <button className='primary' onClick={run}>
          Chạy bằng el.animate()
        </button>
      </div>
      <div className='rk-stage'>
        <div className='rk-heart' ref={box}>
          ❤
        </div>
      </div>
      <Log lines={lines} />
    </>
  );
}
