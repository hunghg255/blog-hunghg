import { useEffect, useMemo, useState } from 'react';
import { allowValue, allows, createConfirmedStore, disallowValue, type ListState, type OnlinePolicy } from '../lib/confirmedSettings';
import { Log, sleep, useLog } from './shared';

interface Settings {
  online: boolean;
  policy: OnlinePolicy;
  lists: Record<string, ListState>;
}

const FRIENDS = ['An', 'Bình', 'Chi', 'Dũng'];

export default function ConfirmedSettingsDemo() {
  const [delay, setDelay] = useState(800);
  const [failNext, setFailNext] = useState(false);
  const [, force] = useState(0);
  const { lines, add } = useLog();
  const ctl = useMemo(() => ({ delay: 800, failNext: false }), []);
  ctl.delay = delay;
  ctl.failNext = failNext;

  const store = useMemo(
    () =>
      createConfirmedStore<Settings>({
        initial: { online: true, policy: 'blocklist', lists: {} },
        windowId: 'tab-1',
        async send(patch) {
          const fail = ctl.failNext;
          if (fail) setFailNext(false);
          add(`→ gửi ${JSON.stringify(patch)}`);
          await sleep(ctl.delay);
          if (fail) throw new Error('500');
          add(`← máy chủ nhận ${Object.keys(patch).join(', ')}`, 'ok');
        },
        onError: (_e, patch) => add(`← lỗi khi gửi ${Object.keys(patch).join(', ')}: quay về bản đã xác nhận, bỏ hàng đợi`, 'err'),
      }),
    [add, ctl],
  );
  useEffect(() => store.subscribe(() => force((n) => n + 1)), [store]);

  const s = store.get();
  const c = store.getConfirmed();
  const setFriend = (name: string, allow: boolean) => {
    const v = allow ? allowValue(s.policy) : disallowValue(s.policy);
    store.set({ lists: { ...s.lists, [name]: v } });
  };

  const row = (st: Settings, label: string) => (
    <div className='card'>
      <b>{label}</b>
      <div className='muted'>
        {st.online ? 'online' : 'ẩn'} · {st.policy === 'allowlist' ? 'chỉ danh sách cho phép' : 'mọi người trừ danh sách chặn'}
      </div>
      <div style={{ marginTop: 6 }}>
        {FRIENDS.map((f) => (
          <span key={f} className={`badge ${allows(st.policy, st.online, st.lists[f]) ? 'ok' : 'err'}`} style={{ marginRight: 4 }}>
            {f}
          </span>
        ))}
      </div>
    </div>
  );

  return (
    <div className='page'>
      <p className='hint'>
        Giao diện đổi ngay khi bấm (bản hiển thị). Request gửi lần lượt; bản đã xác nhận chỉ đổi khi máy chủ trả lời thành công. Bật "lần gửi kế tiếp
        lỗi", bấm vài thay đổi liền nhau rồi xem mọi thứ quay về bản đã xác nhận.
      </p>
      <div className='toolbar'>
        <label className='switch'>
          <input type='checkbox' checked={s.online} onChange={(e) => store.set({ online: e.target.checked })} /> Hiện là đang online
        </label>
        <select value={s.policy} onChange={(e) => store.set({ policy: e.target.value as OnlinePolicy })}>
          <option value='blocklist'>Mọi người, trừ danh sách chặn</option>
          <option value='allowlist'>Chỉ danh sách cho phép</option>
        </select>
        <select value={delay} onChange={(e) => setDelay(+e.target.value)}>
          <option value={300}>Máy chủ 300 ms</option>
          <option value={800}>Máy chủ 800 ms</option>
          <option value={2000}>Máy chủ 2 s</option>
        </select>
        <label className='switch'>
          <input type='checkbox' checked={failNext} onChange={(e) => setFailNext(e.target.checked)} /> Lần gửi kế tiếp lỗi
        </label>
      </div>
      <div className='toolbar'>
        {FRIENDS.map((f) => {
          const ok = allows(s.policy, s.online, s.lists[f]);
          return (
            <button key={f} className='btn' disabled={!s.online} onClick={() => setFriend(f, !ok)}>
              {ok ? 'Ẩn với' : 'Hiện với'} {f}
            </button>
          );
        })}
        <button className='btn' onClick={() => {
            store.applyRemote({ windowId: 'tab-2', patch: { online: !c.online } });
            add('Kênh realtime: tab khác đổi online, áp vào cả hai bản', 'warn');
          }}>
          Tab khác đổi online
        </button>
        <button className='btn' onClick={() => {
            store.applyRemote({ windowId: 'tab-1', patch: { online: !s.online } });
            add('Kênh realtime: tin do chính tab này gửi, bỏ qua');
          }}>
          Tin vọng lại của chính tab này
        </button>
        <span className='muted'>Đang chờ: {store.pending()}</span>
      </div>
      <div className='split'>
        {row(s, 'Bản hiển thị')}
        {row(c, 'Bản máy chủ đã xác nhận')}
      </div>
      <Log lines={lines} />
    </div>
  );
}
