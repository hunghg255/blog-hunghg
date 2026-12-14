import { useEffect, useRef, useState } from 'react';
import {
  type Controller,
  FakeDocument,
  type FakeKind,
  type FsDocument,
  type FsElement,
  createController,
  createLegacyController,
  isSupported,
  legacyIsSupported,
} from '../lib/fullscreenController';
import { Log, Stat, useLog } from './shared';

const KINDS: Array<[FakeKind, string]> = [
  ['both', 'Phát cả tên webkit lẫn tên chuẩn'],
  ['webkit-old', 'Chỉ có API webkit cũ'],
  ['none', 'Không hỗ trợ'],
];

interface Env {
  doc: FakeDocument;
  page: FsElement;
  player: FsElement;
  legacy: Controller;
  fresh: Controller;
  heardLegacy: number;
  heardFresh: number;
  rejections: number;
}

function setup(kind: FakeKind, onError: (r: unknown) => void): Env {
  const doc = new FakeDocument(kind);
  const page = doc.element();
  const player = doc.element(page);
  const ref = { current: player };
  const env: Env = {
    doc,
    page,
    player,
    legacy: createLegacyController(doc, ref),
    fresh: createController(doc, ref, { countAncestor: true, onError }),
    heardLegacy: 0,
    heardFresh: 0,
    rejections: 0,
  };
  env.legacy.subscribe(() => env.heardLegacy++);
  env.fresh.subscribe(() => env.heardFresh++);
  return env;
}

export default function FullscreenDemo() {
  const { lines, add, clear } = useLog();
  const [kind, setKind] = useState<FakeKind>('both');
  const [, setTick] = useState(0);
  const env = useRef<Env | null>(null);
  if (env.current == null) env.current = setup('both', (r) => add(`Bản mới bắt được lỗi: ${String((r as Error)?.message ?? r)}`, 'ok'));
  const e = env.current;

  useEffect(() => {
    // Promise bị từ chối mà không ai bắt: đếm thay vì để lọt ra console
    const onRejection = (ev: PromiseRejectionEvent) => {
      if (ev.reason === undefined) {
        ev.preventDefault();
        if (env.current) env.current.rejections++;
        setTick((t) => t + 1);
      }
    };
    window.addEventListener('unhandledrejection', onRejection);
    return () => window.removeEventListener('unhandledrejection', onRejection);
  }, []);

  function choose(k: FakeKind) {
    env.current = setup(k, (r) => add(`Bản mới bắt được lỗi: ${String((r as Error)?.message ?? r)}`, 'ok'));
    setKind(k);
    add(`Trình duyệt giả: ${KINDS.find((x) => x[0] === k)?.[1]}`, 'muted');
  }

  function report(label: string) {
    const x = env.current!;
    add(label, 'muted');
    add(`Bản gốc: người nghe chạy ${x.heardLegacy} lần, nghĩ đang toàn màn hình: ${x.legacy.isFullscreen()}`, 'warn');
    add(`Bản mới: người nghe chạy ${x.heardFresh} lần, nghĩ đang toàn màn hình: ${x.fresh.isFullscreen()}`, 'ok');
    setTick((t) => t + 1);
  }

  const realDoc = typeof document !== 'undefined' ? (document as unknown as FsDocument) : null;

  return (
    <div className='page'>
      <p className='hint'>
        Trình phát dùng một document giả để thử ba kiểu trình duyệt. Dòng trên cùng hỏi chính trình duyệt bạn đang mở: bản gốc hỏi xem
        fullscreenEnabled có phải hàm không, mà nó là boolean, nên luôn trả lời không hỗ trợ.
      </p>
      <div className='stats'>
        <Stat label='typeof document.fullscreenEnabled' value={realDoc ? typeof realDoc.fullscreenEnabled : '?'} />
        <Stat label='Hỗ trợ? (gốc / mới, trình duyệt thật)' value={realDoc ? `${legacyIsSupported(realDoc)} / ${isSupported(realDoc)}` : '?'} />
      </div>
      <div className='toolbar'>
        {KINDS.map(([k, label]) => (
          <button key={k} className={`btn${k === kind ? ' active' : ''}`} onClick={() => choose(k)}>
            {label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <button
          className='btn'
          onClick={() => {
            e.heardLegacy = 0;
            e.heardFresh = 0;
            try {
              e.legacy.set(true);
            } catch (err) {
              add(`Bản gốc ném lỗi: ${(err as Error).message}`, 'err');
            }
            setTimeout(() => report('Bản gốc gọi phóng to player'), 0);
          }}
        >
          Phóng to (bản gốc gọi)
        </button>
        <button
          className='btn'
          onClick={() => {
            e.heardLegacy = 0;
            e.heardFresh = 0;
            void e.fresh.set(true)?.then((ok) => report(`Bản mới gọi phóng to player: ${ok ? 'thành công' : 'không được'}`));
          }}
        >
          Phóng to (bản mới gọi)
        </button>
        <button
          className='btn'
          onClick={() => {
            e.heardLegacy = 0;
            e.heardFresh = 0;
            e.doc.enter(e.page);
            report('Cả trang (cha của player) được phóng to');
          }}
        >
          Phóng to cả trang
        </button>
        <button
          className='btn'
          onClick={() => {
            e.heardLegacy = 0;
            e.heardFresh = 0;
            e.doc.enter(null);
            report('Thoát toàn màn hình');
          }}
        >
          Thoát
        </button>
        <button
          className='btn'
          onClick={() => {
            choose(kind);
            clear();
          }}
        >
          Đặt lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='Listener gắn vào document (gốc / mới)' value={`${e.legacy.attachCount()} / ${e.fresh.attachCount()}`} />
        <Stat label='Lần chạy người nghe (gốc / mới)' value={`${e.heardLegacy} / ${e.heardFresh}`} />
        <Stat label='Promise bị từ chối không ai bắt' value={e.rejections} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
