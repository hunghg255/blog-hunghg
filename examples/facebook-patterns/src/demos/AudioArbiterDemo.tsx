import { useEffect, useReducer, useRef, useState } from 'react';
import { AudioArbiter, getAudioContext, type AudioUnitState, type Reason } from '../lib/audioArbiter';
import { Log, Stat, useLog } from './shared';
import './AudioArbiterDemo.css';

const FREQ: Record<string, number> = { A: 262, B: 330, C: 392, 'C-ad': 523, D: 440, E: 494, F: 587 };
const LABEL: Record<string, string> = { A: 'Video A', B: 'Video B', C: 'Video C', 'C-ad': 'Quảng cáo chèn của C', D: 'Video D', E: 'Video E', F: 'Video F' };

export default function AudioArbiterDemo() {
  const [arbitrate, setArbitrate] = useState(true);
  // tạo lại toàn bộ khi bật/tắt điều phối
  return (
    <div className='page aa-demo'>
      <h1>Một trang, nhiều video, chỉ một tiếng</h1>
      <p className='hint'>
        Bảng tin có nhiều video cùng chạy. Video tự phát (autoplay) không được giành tiếng của video người dùng đang nghe; thao tác của
        người dùng thì giành được. Bộ điều phối ghi lại lý do của mỗi lần tắt tiếng và chỉ trả lại tiếng cho những gì chính nó đã tắt.
      </p>
      <label>
        <input type='checkbox' checked={arbitrate} onChange={(e) => setArbitrate(e.target.checked)} data-testid='toggle-arbiter' /> bật bộ
        điều phối
      </label>
      <Board key={String(arbitrate)} arbitrate={arbitrate} />
    </div>
  );
}

function Board({ arbitrate }: { arbitrate: boolean }) {
  const { lines, add } = useLog(40);
  const [, force] = useReducer((n: number) => n + 1, 0);
  const arbiter = useRef<AudioArbiter>(null as unknown as AudioArbiter);
  const states = useRef(new Map<string, AudioUnitState>());
  const [sound, setSound] = useState(false);
  const nodes = useRef(new Map<string, { osc: OscillatorNode; gain: GainNode }>());

  if (!arbiter.current) {
    const a = new AudioArbiter();
    a.onEvent = (e) => add(e.text, e.tone);
    arbiter.current = a;
  }

  const apply = (id: string, patch: Partial<AudioUnitState>) => {
    const prev = states.current.get(id);
    if (!prev) return;
    const next = { ...prev, ...patch };
    states.current.set(id, next);
    if (arbitrate) arbiter.current.update(next);
    force();
  };

  const addUnit = (id: string, groupId = 'g' + id) => {
    if (states.current.has(id)) return;
    const s: AudioUnitState = {
      id,
      groupId,
      muted: arbiter.current.initialMuted(),
      paused: true,
      volume: arbiter.current.scope.volume,
      lastMuteReason: null,
      lastPlayReason: null,
    };
    states.current.set(id, s);
    arbiter.current.register(s, {
      setMuted: (m: boolean, r: Reason) => {
        add(`→ ${LABEL[id] ?? id}: ${m ? 'tắt' : 'bật'} tiếng (${r})`, 'muted');
        apply(id, { muted: m, lastMuteReason: r });
      },
      setVolume: (v: number) => apply(id, { volume: v }),
    });
    add(`${LABEL[id] ?? id} xuất hiện, khởi động ${s.muted ? 'không tiếng' : 'có tiếng'} (theo lựa chọn đã nhớ)`, 'muted');
    force();
  };

  useEffect(() => {
    ['A', 'B'].forEach((id) => addUnit(id));
    addUnit('C', 'gC');
    addUnit('C-ad', 'gC');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // âm thanh thật: mỗi video một nốt, chỉ kêu khi đang chạy và không tắt tiếng
  const list = [...states.current.values()];
  useEffect(() => {
    const ctx = sound ? getAudioContext() : null;
    for (const s of list) {
      let n = nodes.current.get(s.id);
      if (ctx && !n) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = FREQ[s.id] ?? 440;
        osc.type = 'sine';
        gain.gain.value = 0;
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        n = { osc, gain };
        nodes.current.set(s.id, n);
      }
      if (n && ctx) {
        const audible = sound && !s.muted && !s.paused;
        n.gain.gain.setTargetAtTime(audible ? 0.06 * s.volume : 0, ctx.currentTime, 0.03);
      }
    }
  });
  useEffect(
    () => () => {
      nodes.current.forEach((n) => {
        n.osc.stop();
        n.osc.disconnect();
      });
      nodes.current.clear();
    },
    [],
  );

  const audible = list.filter((s) => !s.muted && !s.paused);
  const groups = new Set(audible.map((s) => s.groupId));
  const extra = ['D', 'E', 'F'].find((id) => !states.current.has(id));

  const toggleSound = async () => {
    const ctx = getAudioContext();
    if (!ctx) {
      add('trình duyệt không có Web Audio', 'err');
      return;
    }
    if (ctx.state === 'suspended') await ctx.resume(); // cần cử chỉ của người dùng
    setSound((v) => !v);
  };

  return (
    <section>
      <div className='toolbar'>
        <button onClick={toggleSound} data-testid='real-sound'>
          {sound ? '🔊 Tắt tiếng thật' : '🔈 Nghe tiếng thật (mỗi video một nốt)'}
        </button>
        {extra && <button onClick={() => addUnit(extra)}>Cuộn tới {LABEL[extra]}</button>}
      </div>
      <div className='aa-grid'>
        {list.map((s) => (
          <div key={s.id} className={'card aa-card' + (!s.muted && !s.paused ? ' audible' : '') + (s.groupId === 'gC' ? ' grouped' : '')}>
            <div className='aa-head'>
              <b>{LABEL[s.id] ?? s.id}</b>
              <span className='muted'>{s.groupId}</span>
            </div>
            <div className='aa-screen' data-testid={`state-${s.id}`}>
              {s.paused ? '⏸' : '▶'} {s.muted ? '🔇' : '🔊'}
            </div>
            <div className='aa-btns'>
              <button onClick={() => apply(s.id, { paused: !s.paused, lastPlayReason: 'user_initiated' })}>{s.paused ? 'Play' : 'Pause'}</button>
              <button onClick={() => apply(s.id, { muted: !s.muted, lastMuteReason: 'user_initiated' })}>{s.muted ? 'Bật tiếng' : 'Tắt tiếng'}</button>
              <button
                onClick={() => apply(s.id, { paused: false, muted: arbiter.current.initialMuted(), lastPlayReason: 'autoplay_initiated' })}
                title='Video cuộn vào giữa màn hình và tự chạy'
              >
                Tự phát
              </button>
            </div>
            <label className='aa-vol'>
              Âm lượng{' '}
              <input
                type='range'
                min={0}
                max={1}
                step={0.1}
                value={s.volume}
                onChange={(e) => apply(s.id, { volume: +e.target.value, lastMuteReason: s.lastMuteReason })}
              />
            </label>
            <small className='muted'>
              lần tắt/bật tiếng cuối: {s.lastMuteReason ?? '—'}
              <br />
              lần play cuối: {s.lastPlayReason ?? '—'}
            </small>
          </div>
        ))}
      </div>
      <div className='stats'>
        <Stat label='nhóm đang phát ra tiếng' value={<span className={groups.size > 1 ? 'err' : 'ok'} data-testid='audible-groups'>{groups.size}</span>} />
        <Stat label='lựa chọn đã nhớ' value={arbiter.current.scope.muted ? 'im lặng' : 'có tiếng'} />
        <Stat label='âm lượng đã nhớ' value={arbiter.current.scope.volume} />
      </div>
      {!arbitrate && <p className='warn'>Không điều phối: mỗi video tự làm theo nút của nó, bật tiếng hai video là nghe hai tiếng chồng nhau.</p>}
      <Log lines={lines} />
    </section>
  );
}
