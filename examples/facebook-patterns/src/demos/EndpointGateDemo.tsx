import { useRef, useState } from 'react';
import { EndpointGate, type Decision, type GateConfig, type Params } from '../lib/endpointGate';
import { Log, Stat, useLog } from './shared';

const ME = '1001';
const config = (legacyDirectedBug: boolean): GateConfig => ({
  supported: ['message', 'tagged_users', 'backdated_date', 'share_dialog_message', 'share_dialog_link', 'edit_message', 'edit_tagged_users'],
  ignorable: { create: ['composer_session_id'], share: ['composer_session_id'], edit: ['composer_session_id', 'story_token'] },
  legacyOnly: { create: ['sell_price', 'boosted_post_config'], edit: ['sell_price'] },
  currentAccount: ME,
  gates: { share: false, pageVisitor: (id) => id === 'page-ok' },
  legacyDirectedBug,
});

const FIELDS: { key: string; label: string; on: unknown; off: unknown }[] = [
  { key: 'tagged_users', label: 'Gắn thẻ bạn', on: ['42'], off: [] },
  { key: 'sell_price', label: 'Giá bán', on: '100000', off: '' },
  { key: 'feeling', label: 'Cảm xúc', on: 'vui', off: null },
  { key: 'link', label: 'Liên kết', on: 'https://example.com', off: '' },
  { key: 'story_token', label: 'Token của bài', on: 'tok_1', off: undefined },
];

export default function EndpointGateDemo() {
  const { lines, add, clear } = useLog(40);
  const [bug, setBug] = useState(false);
  const [on, setOn] = useState<Record<string, boolean>>({});
  const [, force] = useState(0);
  const gate = useRef(new EndpointGate(config(false)));

  const params: Params = { message: 'Xin chào', composer_session_id: 's-1' };
  for (const f of FIELDS) params[f.key] = on[f.key] ? f.on : f.off;

  function show(label: string, d: Decision) {
    add(
      `${label}: ${d.useNew ? 'đi đường mới' : `đường cũ (${d.reason}${d.params ? `: ${d.params.join(', ')}` : ''})`}`,
      d.useNew ? 'ok' : 'warn',
    );
    force((n) => n + 1);
  }

  const top = [...gate.current.counters.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  return (
    <div className='page'>
      <p className='hint'>
        Bật tắt vài tham số của bài rồi gửi ba loại yêu cầu. Đăng và sửa bài dùng danh sách chặn; chia sẻ dùng danh sách cho phép, nên
        tham số lạ như "Cảm xúc" giữ yêu cầu chia sẻ ở đường cũ còn đăng bài vẫn lọt sang đường mới.
      </p>
      <div className='toolbar'>
        {FIELDS.map((f) => (
          <button key={f.key} className={'btn' + (on[f.key] ? ' active' : '')} onClick={() => setOn({ ...on, [f.key]: !on[f.key] })}>
            {f.label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <button className='btn primary' onClick={() => show('đăng trạng thái', gate.current.decideCreate(params, ME, { type: 'user', id: ME }))}>
          Đăng trạng thái
        </button>
        <button className='btn' onClick={() => show('đăng lên Trang', gate.current.decideCreate(params, ME, { type: 'page', id: 'page-new' }))}>
          Đăng lên Trang
        </button>
        <button className='btn' onClick={() => show('chia sẻ cho mình', gate.current.decideShare(params, ME, ME, 'self'))}>
          Chia sẻ cho mình
        </button>
        <button className='btn' onClick={() => show('chia sẻ lên tường bạn', gate.current.decideShare(params, ME, '2002', 'self'))}>
          Chia sẻ lên tường bạn
        </button>
        <button className='btn' onClick={() => show('sửa bài', gate.current.decideEdit(params, ME))}>Sửa bài</button>
      </div>
      <div className='toolbar'>
        <button
          className={'btn' + (bug ? ' active' : '')}
          onClick={() => {
            gate.current = new EndpointGate(config(!bug));
            setBug(!bug);
            add(!bug ? 'bật lỗi gốc: so id người đăng với chính nó' : 'tắt lỗi gốc', 'muted');
          }}
        >
          {bug ? 'Đang giữ lỗi gốc' : 'Đã sửa lỗi gốc'}
        </button>
        <button
          className='btn'
          onClick={() => {
            gate.current = new EndpointGate(config(bug));
            clear();
            force((n) => n + 1);
          }}
        >
          Xoá bộ đếm
        </button>
      </div>
      <div className='stats'>
        <Stat label='Tham số khác rỗng' value={Object.keys(params).filter((k) => params[k] != null && params[k] !== '' && !(Array.isArray(params[k]) && !(params[k] as unknown[]).length)).join(', ')} />
        <Stat label='Bộ đếm nhiều nhất' value={top.map(([k, v]) => `${k} ×${v}`).join(' · ') || '-'} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
