import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AutoplayRulesEngine,
  PRESETS,
  pickBest,
  pickBestStable,
  sortCandidates,
  shouldSkipBest,
  throttle,
  type Candidate,
  type Decision,
  type VideoState,
} from '../lib/autoplayRules';
import { Log, Stat, useLog } from './shared';
import './AutoplayRulesDemo.css';

interface Clip {
  id: string;
  title: string;
  hue: number;
  height: number;
  offsetX: number;
}

const CLIPS: Clip[] = [
  { id: 'v1', title: 'Video 1: mèo đuổi bóng', hue: 20, height: 150, offsetX: 0 },
  { id: 'v2', title: 'Video 2: nấu phở', hue: 140, height: 190, offsetX: 0 },
  { id: 'v3', title: 'Video 3: trận bóng', hue: 210, height: 120, offsetX: 0 },
  { id: 'v4', title: 'Video 4: hai clip ngắn đứng cạnh nhau (trái)', hue: 280, height: 140, offsetX: 0 },
  { id: 'v5', title: 'Video 5: hai clip ngắn đứng cạnh nhau (phải)', hue: 320, height: 140, offsetX: 1 },
  { id: 'v6', title: 'Video 6: du lịch Hội An', hue: 50, height: 170, offsetX: 0 },
  { id: 'v7', title: 'Video 7: hướng dẫn CSS', hue: 180, height: 130, offsetX: 0 },
];

interface Runtime {
  muted: boolean;
  paused: boolean;
  ended: boolean;
  lastPlayReason: VideoState['lastPlayReason'];
  lastPauseReason: VideoState['lastPauseReason'];
  visible: number | null;
  rect: Candidate['rect'];
  decision: Decision | null;
  rule: string;
  prevDecision: Decision | null;
  prevRect: Candidate['rect'] | null;
  prevVisible: number | null;
  progress: number;
}

const initRuntime = (): Record<string, Runtime> =>
  Object.fromEntries(
    CLIPS.map((c) => [
      c.id,
      { muted: true, paused: true, ended: false, lastPlayReason: null, lastPauseReason: null, visible: null, rect: { x: 0, y: 0, height: c.height }, decision: null, rule: '', prevDecision: null, prevRect: null, prevVisible: null, progress: 0 },
    ]),
  );

export default function AutoplayRulesDemo() {
  const [preset, setPreset] = useState<keyof typeof PRESETS>('default_feed');
  const [lowBandwidth, setLowBandwidth] = useState(false);
  const [backgrounded, setBackgrounded] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [stable, setStable] = useState(false);
  const [, setTick] = useState(0);
  const { lines, add } = useLog(16);
  const rt = useRef(initRuntime());
  const current = useRef<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const engines = useMemo(() => Object.fromEntries(CLIPS.map((c) => [c.id, new AutoplayRulesEngine(PRESETS[preset])])), [preset]);
  const opts = useRef({ lowBandwidth, backgrounded, dialog, stable });
  opts.current = { lowBandwidth, backgrounded, dialog, stable };
  const rerender = () => setTick((n) => n + 1);

  const play = (id: string, reason: 'user_initiated' | 'autoplay_initiated') => {
    const r = rt.current[id];
    if (!r.paused) return;
    r.paused = false;
    r.ended = false;
    r.lastPlayReason = reason;
    if (reason === 'autoplay_initiated') add(`▶ tự phát ${id}`, 'ok');
  };
  const pause = (id: string, reason: 'user_initiated' | 'autoplay_initiated') => {
    const r = rt.current[id];
    if (r.paused) return;
    r.paused = true;
    r.lastPauseReason = reason;
    if (reason === 'autoplay_initiated') add(`⏸ dừng ${id} (${r.rule})`, 'warn');
  };

  /** Một lượt của manager: mỗi video tự đánh giá luật, rồi chọn một video ALLOW gần tâm nhất. */
  const runManager = useRef(() => {});
  runManager.current = () => {
    const el = scroller.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const o = opts.current;
    for (const c of CLIPS) {
      const r = rt.current[c.id];
      const node = el.querySelector<HTMLElement>(`[data-id='${c.id}']`);
      if (node) {
        const b = node.getBoundingClientRect();
        r.prevRect = r.rect;
        r.rect = { x: Math.round(b.left - box.left), y: Math.round(b.top - box.top), height: Math.round(b.height) };
        const visibleH = Math.max(0, Math.min(b.bottom, box.bottom) - Math.max(b.top, box.top));
        r.prevVisible = r.visible;
        r.visible = Math.round((visibleH / b.height) * 100) / 100;
      }
      const state: VideoState = {
        visiblePercentage: r.visible,
        muted: r.muted,
        paused: r.paused,
        ended: r.ended,
        lastPlayReason: r.lastPlayReason,
        lastPauseReason: r.lastPauseReason,
        backgrounded: o.backgrounded,
        hiddenSubtree: o.dialog,
        bandwidthEstimate: o.lowBandwidth ? 120_000 : 4_000_000,
        isAd: false,
        frozen: false,
      };
      r.prevDecision = r.decision;
      r.decision = engines[c.id].evaluate(state);
      r.rule = engines[c.id].winningRuleName();
      if (r.decision === 'PAUSE') pause(c.id, 'autoplay_initiated');
    }
    const allowed = CLIPS.filter((c) => rt.current[c.id].decision === 'ALLOW');
    const cands: Candidate[] = allowed.map((c) => ({ id: c.id, rect: rt.current[c.id].rect, visiblePercentage: rt.current[c.id].visible ?? 1 }));
    // Như bản gốc: xếp hạng, rồi đi xuống danh sách, bỏ qua ứng viên "không có gì mới" (shouldSkipBest).
    // Video đang phát không bao giờ bị bỏ qua, nên vòng lặp dừng muộn nhất ở nó.
    const ordered = sortCandidates(cands, box.height, o.stable ? 'stable' : 'original');
    let chosen: string | null = null;
    for (const c of ordered) {
      const r = rt.current[c.id];
      const info = { id: c.id, prevDecision: r.prevDecision, decision: r.decision!, prevRect: r.prevRect, rect: r.rect, prevVisible: r.prevVisible, visible: r.visible ?? 1 };
      if (!shouldSkipBest(info, current.current, ordered.length)) {
        chosen = c.id;
        break;
      }
    }
    if (chosen !== current.current) {
      const prev = current.current;
      if (prev && rt.current[prev].decision === 'ALLOW') pause(prev, 'autoplay_initiated');
      if (chosen) play(chosen, 'autoplay_initiated');
      current.current = chosen;
    } else if (chosen && rt.current[chosen].paused && rt.current[chosen].decision === 'ALLOW') {
      play(chosen, 'autoplay_initiated');
    }
    rerender();
  };

  const throttled = useMemo(() => throttle(() => runManager.current(), 200), []);
  useEffect(() => () => throttled.cancel(), [throttled]);
  useEffect(() => {
    runManager.current();
  }, [preset, lowBandwidth, backgrounded, dialog, stable]);

  // "Phát" video: thanh tiến trình chạy, hết thì ended.
  useEffect(() => {
    const id = setInterval(() => {
      let changed = false;
      for (const c of CLIPS) {
        const r = rt.current[c.id];
        if (!r.paused) {
          r.progress = Math.min(1, r.progress + 0.01);
          if (r.progress >= 1) {
            r.paused = true;
            r.ended = true;
            add(`${c.id} phát hết`, 'muted');
            runManager.current();
          }
          changed = true;
        }
      }
      if (changed) rerender();
    }, 100);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const center = scroller.current ? scroller.current.clientHeight / 2 : 180;

  return (
    <div className='page ap-demo'>
      <h1>Video nào được tự phát?</h1>
      <p className='hint'>Cuộn khung bảng tin. Mỗi video tự chạy chuỗi luật (nhãn trên video là luật thắng). Trong các video được phép, chỉ video gần đường tâm (vạch cam) nhất được phát.</p>
      <div className='toolbar'>
        <label>
          Bộ luật{' '}
          <select value={preset} onChange={(e) => setPreset(e.target.value as keyof typeof PRESETS)}>
            {Object.keys(PRESETS).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label>
          <input type='checkbox' checked={lowBandwidth} onChange={(e) => setLowBandwidth(e.target.checked)} /> Mạng chậm (120 kbit/s)
        </label>
        <label>
          <input type='checkbox' checked={backgrounded} onChange={(e) => setBackgrounded(e.target.checked)} /> Tab chạy nền
        </label>
        <label>
          <input type='checkbox' checked={dialog} onChange={(e) => setDialog(e.target.checked)} /> Dialog che bảng tin
        </label>
        <label>
          <input type='checkbox' checked={stable} onChange={(e) => setStable(e.target.checked)} /> Chọn bằng pickBestStable
        </label>
      </div>
      <div className='ap-frame'>
        <div className='ap-feed' ref={scroller} onScroll={throttled}>
          <div className='ap-gap'>Cuộn xuống ↓</div>
          {CLIPS.reduce<Array<Clip[]>>((rows, c) => {
            if (c.offsetX && rows.length) rows[rows.length - 1].push(c);
            else rows.push([c]);
            return rows;
          }, []).map((row) => (
            <div className='ap-row' key={row[0].id}>
              {row.map((c) => {
                const r = rt.current[c.id];
                return (
                  <article key={c.id} data-id={c.id} className={`ap-card${current.current === c.id ? ' chosen' : ''}`} style={{ height: c.height, background: `hsl(${c.hue} 60% 35%)` }}>
                    <header>
                      <b>{c.title}</b>
                      <span className={`ap-badge ${r.decision?.toLowerCase() ?? ''}`}>
                        {r.decision ?? '–'} · {r.rule}
                      </span>
                    </header>
                    <div className='ap-meta'>
                      {r.paused ? (r.ended ? 'hết' : 'đang dừng') : 'đang phát'} · hiển thị {r.visible == null ? '?' : `${Math.round(r.visible * 100)}%`} · {r.muted ? 'tắt tiếng' : 'có tiếng'}
                    </div>
                    <div className='ap-controls'>
                      <button
                        onClick={() => {
                          if (r.paused) {
                            r.progress = r.ended ? 0 : r.progress;
                            play(c.id, 'user_initiated');
                            add(`Người dùng bấm phát ${c.id}`);
                          } else {
                            pause(c.id, 'user_initiated');
                            add(`Người dùng bấm dừng ${c.id}`);
                          }
                          runManager.current();
                        }}
                      >
                        {r.paused ? '▶' : '⏸'}
                      </button>
                      <button
                        onClick={() => {
                          r.muted = !r.muted;
                          add(`Người dùng ${r.muted ? 'tắt' : 'bật'} tiếng ${c.id}`);
                          runManager.current();
                        }}
                      >
                        {r.muted ? '🔇' : '🔊'}
                      </button>
                    </div>
                    <div className='ap-progress' style={{ width: `${r.progress * 100}%` }} />
                  </article>
                );
              })}
            </div>
          ))}
          <div className='ap-gap' />
        </div>
        <div className='ap-center' style={{ top: center }} />
        {dialog && <div className='ap-dialog'>Dialog đang che bảng tin</div>}
      </div>
      <div className='stats'>
        <Stat label='Đang được chọn' value={current.current ?? 'không'} />
        <Stat label='Số video ALLOW' value={CLIPS.filter((c) => rt.current[c.id].decision === 'ALLOW').length} />
      </div>
      <TieTable />
      <Log lines={lines} />
    </div>
  );
}

/** Ví dụ phép so sánh không bắc cầu: đổi thứ tự đầu vào là đổi video được chọn. */
function TieTable() {
  const viewport = 400;
  const cands: Candidate[] = [
    { id: 'A', rect: { x: 0, y: 150, height: 100 }, visiblePercentage: 0.6 }, // tâm 200: cách tâm 0
    { id: 'B', rect: { x: 0, y: 200, height: 100 }, visiblePercentage: 0.8 }, // cách tâm 50
    { id: 'C', rect: { x: 0, y: 250, height: 100 }, visiblePercentage: 1 }, // cách tâm 100
  ];
  const perms = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ];
  return (
    <details className='ap-tie'>
      <summary>Phép so sánh không bắc cầu: cùng ba video, đổi thứ tự đầu vào</summary>
      <p className='hint'>A cách tâm 0px, B 50px, C 100px, video cao 100px nên vùng hoà là 52.5px: A hoà B, B hoà C, nhưng A không hoà C. Vậy A thắng C (gần tâm hơn), C thắng B (hiển thị nhiều hơn), B thắng A (hiển thị nhiều hơn): một vòng tròn.</p>
      <table>
        <thead>
          <tr>
            <th>Thứ tự đầu vào</th>
            <th>pickBest (sort)</th>
            <th>pickBestStable</th>
          </tr>
        </thead>
        <tbody>
          {perms.map((p) => {
            const input = p.map((i) => cands[i]);
            return (
              <tr key={p.join('')}>
                <td>{input.map((c) => c.id).join(', ')}</td>
                <td>{pickBest(input, viewport)?.id}</td>
                <td>{pickBestStable(input, viewport)?.id}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </details>
  );
}
