import { useEffect, useRef, useState } from 'react';
import {
  answerRedirect,
  createPushRegistrar,
  routeNotificationClick,
  type ClientLike,
  type Permission,
  type PushEnv,
  type SubscriptionLike,
} from '../lib/webPush';
import { Log, useLog } from './shared';
import './WebPushDemo.css';

// Khoá VAPID giả (65 byte, base64url), chỉ để thấy applicationServerKey được truyền.
const FAKE_VAPID = 'BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

interface Tab {
  id: string;
  title: string;
  url: string;
  focused: boolean;
  dirty: boolean;
}

export default function WebPushDemo() {
  const { lines, add, clear } = useLog(40);
  const [real, setReal] = useState({ notification: false, permission: '–', push: false, sw: false });
  const [perm, setPerm] = useState<Permission>('default');
  const [userWill, setUserWill] = useState<'granted' | 'denied'>('granted');
  const [hasSub, setHasSub] = useState(false);
  const [serverOn, setServerOn] = useState(false);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const state = useRef({ perm, userWill, hasSub, endpoint, serverOn, seq: 0 });
  state.current = { ...state.current, perm, userWill, hasSub, endpoint, serverOn };

  const [tabs, setTabs] = useState<Tab[]>([
    { id: 't1', title: 'Bảng tin', url: '/', focused: true, dirty: true },
    { id: 't2', title: 'Hồ sơ', url: '/profile', focused: false, dirty: false },
  ]);
  const [newWindow, setNewWindow] = useState<string | null>(null);

  useEffect(() => {
    setReal({
      notification: typeof Notification !== 'undefined',
      permission: typeof Notification !== 'undefined' ? Notification.permission : 'không có',
      push: typeof window !== 'undefined' && 'PushManager' in window,
      sw: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
    });
  }, []);

  // Môi trường giả: trình duyệt, push service và server đều chạy trong trang.
  const env: PushEnv = {
    permission: () => state.current.perm,
    requestPermission: async () => {
      const p = state.current.userWill;
      add(`hộp xin quyền hiện ra, người dùng chọn "${p}"`, p === 'granted' ? 'ok' : 'warn');
      state.current.perm = p;
      setPerm(p);
      return p;
    },
    getSubscription: async () =>
      state.current.hasSub && state.current.endpoint
        ? {
            endpoint: state.current.endpoint,
            toJSON: () => ({ keys: { p256dh: 'BMk…', auth: 'x3…' } }),
            unsubscribe: async () => {
              state.current.hasSub = false;
              setHasSub(false);
              add('unsubscribe() xong', 'muted');
              return true;
            },
          }
        : null,
    subscribe: async (o) => {
      const ep = `https://push.example/send/${++state.current.seq}`;
      add(`pushManager.subscribe(userVisibleOnly, khoá ${o.applicationServerKey?.length ?? 0} byte) -> ${ep}`);
      state.current.hasSub = true;
      state.current.endpoint = ep;
      setHasSub(true);
      setEndpoint(ep);
      return { endpoint: ep, toJSON: () => ({ keys: { p256dh: 'BMk…', auth: 'x3…' } }) } satisfies SubscriptionLike;
    },
    send: async (path, body) => {
      add(`server <- ${path} ${JSON.stringify(body)}`, path === 'register' ? 'ok' : 'warn');
      const on = path === 'register';
      state.current.serverOn = on;
      setServerOn(on);
    },
  };
  const registrar = createPushRegistrar(env, { appId: 'demo', vapidKey: FAKE_VAPID });

  async function reload() {
    add('— tải lại trang —', 'muted');
    try {
      const action = await registrar.syncOnLoad(state.current.serverOn);
      add(`quyết định: ${action}`);
    } catch (e) {
      add((e as Error).message, 'err');
    }
  }

  async function enable() {
    try {
      await registrar.register();
    } catch (e) {
      add((e as Error).message, 'err');
    }
  }

  function revokeInBrowser() {
    // Người dùng tắt trong cài đặt trình duyệt: subscription mất, server không hay biết.
    setPerm('denied');
    setHasSub(false);
    state.current.perm = 'denied';
    state.current.hasSub = false;
    add('người dùng chặn thông báo trong cài đặt trình duyệt (server không được báo)', 'warn');
  }

  function rotateEndpoint() {
    if (!state.current.hasSub) return;
    const ep = `https://push.example/send/${++state.current.seq}`;
    state.current.endpoint = ep;
    setEndpoint(ep);
    add(`push service đổi endpoint thành ${ep} (server vẫn giữ cái cũ)`, 'warn');
  }

  async function clickNotification() {
    setNewWindow(null);
    const url = '/messages/t/42';
    const clients: ClientLike[] = tabs.map((t) => ({
      id: t.id,
      focused: t.focused,
      visibilityState: t.focused ? 'visible' : 'hidden',
      focus: async () => setTabs((ts) => ts.map((x) => ({ ...x, focused: x.id === t.id }))),
      postMessage: (msg, [port]) => {
        // Phía cửa sổ: trả lời qua cổng MessageChannel thật.
        const ok = answerRedirect(msg, port, {
          hasUnsavedChanges: () => t.dirty,
          origin: location.origin,
          navigate: (u) => setTabs((ts) => ts.map((x) => (x.id === t.id ? { ...x, url: u, title: 'Tin nhắn' } : x))),
        });
        add(`${t.title}: ${ok ? 'đồng ý chuyển trang' : 'từ chối (đang soạn dở)'}`, ok ? 'ok' : 'warn');
      },
    }));
    const res = await routeNotificationClick(clients, url, async (u) => setNewWindow(u), 500);
    add(res.via === 'new' ? `không tab nào nhận, mở cửa sổ mới ${url}` : `dùng lại tab ${res.clientId}`, 'muted');
  }

  return (
    <div className='page wp-demo'>
      <h1>Web Push: đăng ký, đồng bộ lại, và bấm thông báo mở đúng tab</h1>
      <p className='hint'>
        Trình duyệt này: Notification {real.notification ? 'có' : 'không có'} (quyền: {real.permission}), PushManager {real.push ? 'có' : 'không'}, service worker{' '}
        {real.sw ? 'có' : 'không'}. Demo không xin quyền thật; trình duyệt, push service và server đều được mô phỏng ngay trong trang.
      </p>

      <section className='card'>
        <h2>1. Mỗi lần tải trang</h2>
        <div className='wp-grid'>
          <span>Quyền thông báo</span>
          <b className={`wp-perm ${perm}`}>{perm}</b>
          <span>Subscription trong trình duyệt</span>
          <b>{hasSub ? endpoint : 'không có'}</b>
          <span>Server tin là máy này bật</span>
          <b>{serverOn ? 'có' : 'không'}</b>
        </div>
        <div className='toolbar'>
          <label>
            khi được hỏi, người dùng sẽ chọn{' '}
            <select value={userWill} onChange={(e) => setUserWill(e.target.value as 'granted' | 'denied')}>
              <option value='granted'>Cho phép</option>
              <option value='denied'>Chặn</option>
            </select>
          </label>
        </div>
        <div className='toolbar'>
          <button className='btn primary' onClick={enable}>
            Bật thông báo
          </button>
          <button className='btn' onClick={reload}>
            Tải lại trang
          </button>
          <button className='btn' onClick={rotateEndpoint} disabled={!hasSub}>
            Push service đổi endpoint
          </button>
          <button className='btn' onClick={revokeInBrowser}>
            Chặn trong cài đặt trình duyệt
          </button>
          <button className='btn' onClick={() => registrar.unregister().catch((e) => add(String(e), 'err'))} disabled={!hasSub}>
            Tắt thông báo
          </button>
        </div>
      </section>

      <section className='card'>
        <h2>2. Bấm vào thông báo</h2>
        <p className='hint'>Service worker hỏi từng tab qua MessageChannel. Tab đang soạn dở từ chối để không mất chữ; không tab nào nhận thì mở cửa sổ mới.</p>
        <div className='wp-tabs'>
          {tabs.map((t) => (
            <div key={t.id} className={`wp-tab ${t.focused ? 'focused' : ''}`}>
              <b>{t.title}</b>
              <code>{t.url}</code>
              <label className='switch'>
                <input type='checkbox' checked={t.dirty} onChange={(e) => setTabs((ts) => ts.map((x) => (x.id === t.id ? { ...x, dirty: e.target.checked } : x)))} />{' '}
                đang soạn dở
              </label>
              <label className='switch'>
                <input type='radio' name='wp-focus' checked={t.focused} onChange={() => setTabs((ts) => ts.map((x) => ({ ...x, focused: x.id === t.id })))} /> đang
                focus
              </label>
            </div>
          ))}
          {newWindow && (
            <div className='wp-tab focused'>
              <b>Cửa sổ mới</b>
              <code>{newWindow}</code>
            </div>
          )}
        </div>
        <div className='toolbar'>
          <button className='btn primary' onClick={clickNotification}>
            Bấm thông báo "Lan: tối nay đi ăn không?"
          </button>
        </div>
      </section>

      <div className='toolbar'>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <Log lines={lines} />
    </div>
  );
}
