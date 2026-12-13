import { useRef, useState } from 'react';
import { DeferredRef, Priority, createFakeModuleSystem, createScheduler, type Handle, type PriorityLevel } from '../lib/deferredModule';
import { Log, Stat, useLog } from './shared';

const NAMES: Record<number, string> = { 1: 'Immediate', 2: 'UserBlocking', 3: 'Normal', 4: 'Low', 5: 'Idle' };
const LATENCY = 800;

function setup() {
  const fake = createFakeModuleSystem({ EmojiPicker: () => ({ name: 'EmojiPicker', open: () => 'mở bảng emoji' }) }, LATENCY);
  const scheduler = createScheduler();
  const ref = new DeferredRef<{ name: string; open(): string }>('EmojiPicker', fake.system, scheduler);
  return { fake, scheduler, ref };
}

export default function DeferredModuleDemo() {
  const { lines, add } = useLog();
  const env = useRef(setup());
  const handles = useRef<Handle[]>([]);
  const [, force] = useState(0);
  const [level, setLevel] = useState<PriorityLevel>(Priority.UserBlocking);
  const t0 = useRef(performance.now());
  const ms = () => `${Math.round(performance.now() - t0.current)}ms`;

  const keep = (h: Handle) => {
    handles.current.push(h);
    force((n) => n + 1);
  };
  const report = (how: string) => (m: { open(): string }) => {
    add(`${how}: chạy sau ${ms()}, mức ưu tiên lúc chạy = ${NAMES[env.current.scheduler.getCurrentPriorityLevel()]}, ${m.open()}`, 'ok');
    force((n) => n + 1);
  };

  const reset = () => {
    handles.current.forEach((h) => h.remove());
    handles.current = [];
    env.current = setup();
    add('làm lại: module chưa tải', 'muted');
    force((n) => n + 1);
  };

  const { ref, fake, scheduler } = env.current;
  return (
    <div className='page'>
      <p className='hint'>
        Một tham chiếu tới module chưa tải. <code>onReady</code> chỉ chờ, không tự tải: bấm nó rồi đợi, không có gì xảy ra cho tới khi bạn bấm "Trang tự tải module" (giống một
        giai đoạn sau của trang). <code>onReadyImmediately</code> tải ngay, và gọi lại hàm của bạn ở đúng mức ưu tiên lúc bạn gọi, dù module về sau {LATENCY}ms. Module đã có thì nó
        gọi luôn, đồng bộ.
      </p>
      <div className='toolbar'>
        <label className='switch'>
          Mức ưu tiên khi bấm
          <select value={level} onChange={(e) => setLevel(Number(e.target.value) as PriorityLevel)}>
            {Object.entries(NAMES).map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className='toolbar'>
        <button
          className='btn'
          onClick={() => {
            t0.current = performance.now();
            keep(ref.onReady(report('onReady')));
            add('onReady: đăng ký chờ, không tải', 'muted');
          }}
        >
          onReady
        </button>
        <button
          className='btn primary'
          onClick={() => {
            t0.current = performance.now();
            let sync = true;
            scheduler.runWithPriority(level, () => {
              keep(
                ref.onReadyImmediately((m) => {
                  report(sync ? 'onReadyImmediately (đồng bộ)' : 'onReadyImmediately')(m);
                }),
              );
            });
            sync = false;
            add(`onReadyImmediately gọi ở mức ${NAMES[level]}`, 'muted');
          }}
        >
          onReadyImmediately
        </button>
        <button
          className='btn'
          onClick={() => {
            handles.current.forEach((h) => h.remove());
            add(`huỷ ${handles.current.length} lời đăng ký`, 'warn');
            handles.current = [];
            force((n) => n + 1);
          }}
        >
          Huỷ hết
        </button>
        <button
          className='btn'
          onClick={() => {
            fake.system.load('EmojiPicker', () => undefined);
            add('trang tự tải module (giai đoạn sau)', 'muted');
            force((n) => n + 1);
          }}
        >
          Trang tự tải module
        </button>
        <button className='btn' onClick={reset}>
          Làm lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Module đã có' value={ref.getModuleIfRequireable() ? 'có' : 'chưa'} />
        <Stat label='Số lần tải' value={fake.loadCount()} />
        <Stat label='Lời đăng ký giữ' value={handles.current.length} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
