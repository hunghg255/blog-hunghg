import { useEffect, useMemo, useState } from 'react';
import { createRevertableStore, type State } from '../lib/revertableStore';
import { Log, Stat, useLog } from './shared';

interface Ad {
  name: string;
  budget: number;
}

function makeStore(onError: (s: string, a: string) => void) {
  const st = createRevertableStore({ onError: (_e, s, a) => onError(s, a), historyLimit: 30 });
  st.register<Ad[]>({
    name: 'ads',
    initial: [
      { name: 'Khuyến mãi Tết', budget: 200 },
      { name: 'Ra mắt sản phẩm', budget: 150 },
    ],
    actions: ['ad/add', 'ad/budget', 'ad/crash'],
    reduce: (s, a) => {
      if (a.type === 'ad/add') return [...s, { name: String(a.name), budget: 100 }];
      if (a.type === 'ad/budget') return s.map((ad, i) => (i === a.index ? { ...ad, budget: Math.max(0, ad.budget + Number(a.delta)) } : ad));
      return s;
    },
  });
  st.register<number>({
    name: 'total',
    initial: 350,
    deps: ['ads'],
    actions: [],
    reduce: (_s, _a, all) => (all.ads as Ad[]).reduce((t, ad) => t + ad.budget, 0),
  });
  st.register<string>({
    name: 'warning',
    initial: '',
    deps: ['total'],
    actions: [],
    reduce: (_s, _a, all) => ((all.total as number) > 600 ? 'vượt ngân sách tháng 600' : ''),
  });
  st.register<number>({
    name: 'audit',
    initial: 0,
    actions: ['ad/crash'],
    reduce: () => {
      throw new Error('lỗi giả trong store audit');
    },
  });
  st.register<string>({ name: 'tab', initial: 'chiến dịch', actions: ['ui/tab'], reduce: (_s, a) => String(a.tab) });
  return st;
}

export default function RevertReplayDemo() {
  const { lines, add, clear } = useLog(40);
  const st = useMemo(() => makeStore((s, a) => add(`lỗi trong store "${s}" khi xử lý ${a}, các store khác vẫn chạy`, 'err')), [add]);
  const [, force] = useState(0);
  useEffect(() => st.subscribe(() => force((n) => n + 1)), [st]);
  const s: State = st.getState();
  const ads = (s.ads as Ad[] | undefined) ?? [];
  const hist = st.history();

  const dispatch = (type: string, extra: Record<string, unknown> = {}) => {
    st.dispatch({ type, ...extra });
    if (st.isPaused()) add(`${type} xếp hàng (đang xem bản cũ)`, 'warn');
    else {
      const last = st.history().at(-1);
      add(`${type}: chạy [${last?.ran.join(', ')}], đổi [${last?.changed.join(', ')}]`);
    }
  };

  return (
    <div className='page'>
      <p className='hint'>
        Mỗi store khai báo action nó nghe và store nó phụ thuộc. Đổi ngân sách chỉ chạy <code>ads</code>, rồi kéo theo <code>total</code> và{' '}
        <code>warning</code>; đổi tab chỉ chạy <code>tab</code>. Bấm một dòng lịch sử để quay về trạng thái lúc đó: thao tác mới sẽ xếp hàng, rồi chọn giữ bản cũ
        hoặc quay về hiện tại và phát lại hàng đợi.
      </p>
      <div className='toolbar'>
        <button className='btn' onClick={() => dispatch('ad/budget', { index: 0, delta: 100 })}>
          +100 cho quảng cáo 1
        </button>
        <button className='btn' onClick={() => dispatch('ad/budget', { index: 1, delta: -50 })}>
          −50 cho quảng cáo 2
        </button>
        <button className='btn' onClick={() => dispatch('ad/add', { name: `Quảng cáo ${ads.length + 1}` })}>
          Thêm quảng cáo
        </button>
        <button className='btn' onClick={() => dispatch('ui/tab', { tab: s.tab === 'chiến dịch' ? 'nhóm quảng cáo' : 'chiến dịch' })}>
          Đổi tab
        </button>
        <button className='btn' onClick={() => dispatch('ad/crash')}>
          Action làm một store lỗi
        </button>
      </div>
      <div className='stats'>
        <Stat label='Tổng ngân sách' value={String(s.total)} />
        <Stat label='Cảnh báo' value={<span className={s.warning ? 'warn' : 'ok'}>{String(s.warning || 'không')}</span>} />
        <Stat label='Tab' value={String(s.tab)} />
        <Stat label='Chế độ' value={<span className={st.isPaused() ? 'warn' : 'ok'}>{st.isPaused() ? `xem bản cũ, ${st.queued().length} chờ` : 'trực tiếp'}</span>} />
      </div>
      {st.isPaused() && (
        <div className='toolbar'>
          <button
            className='btn primary'
            onClick={() => {
              st.undoRevert();
              add('quay về hiện tại, phát lại hàng đợi', 'ok');
            }}
          >
            Quay về hiện tại và phát lại
          </button>
          <button
            className='btn'
            onClick={() => {
              const n = st.queued().length;
              st.commitRevert();
              add(`giữ bản cũ, bỏ ${n} action đang chờ`, 'warn');
            }}
          >
            Giữ bản cũ
          </button>
        </div>
      )}
      <div className='split'>
        <div className='card'>
          <b>Quảng cáo</b>
          {ads.map((ad) => (
            <div key={ad.name}>
              {ad.name}: {ad.budget}
            </div>
          ))}
        </div>
        <div className='card' style={{ maxHeight: 220, overflow: 'auto', fontSize: 12 }}>
          <b>Lịch sử (bấm để xem lại)</b>
          {hist.length === 0 && <div className='muted'>chưa có action</div>}
          {[...hist].reverse().map((h) => (
            <div key={h.seq} style={{ cursor: 'pointer' }} onClick={() => st.revert(h.state)}>
              #{h.seq} {h.action.type} <span className='muted'>→ {h.changed.join(', ') || 'không đổi'}</span>
            </div>
          ))}
        </div>
      </div>
      <div className='toolbar'>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <Log lines={lines} />
    </div>
  );
}
