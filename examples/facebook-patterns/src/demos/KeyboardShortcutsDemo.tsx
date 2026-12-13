import { useEffect, useRef, useState } from 'react';
import { createShortcutManager, type KeyEventLike, type ShortcutManager } from '../lib/keyboardShortcuts';
import { Log, useLog } from './shared';
import './KeyboardShortcutsDemo.css';

const POSTS = ['Ảnh chuyến đi Đà Lạt', 'Lan đã chia sẻ một video', 'Kỷ niệm 3 năm trước', 'Nhóm Frontend VN: câu hỏi mới', 'Minh cập nhật ảnh đại diện'];

export default function KeyboardShortcutsDemo() {
  const [index, setIndex] = useState(0);
  const [modal, setModal] = useState(false);
  const [help, setHelp] = useState(false);
  const [layers, setLayers] = useState<{ key: string; listening: boolean }[][]>([]);
  const [helpRows, setHelpRows] = useState<{ keys: string[]; description: string }[]>([]);
  const { lines, add, clear } = useLog(40);
  const addRef = useRef(add);
  addRef.current = add;

  // Tạo trong effect: StrictMode chạy effect hai lần, mỗi lần cần một bộ quản lý sạch.
  const mgrRef = useRef<ShortcutManager | null>(null);

  const registerPage = () => {
    const mgr = mgrRef.current;
    if (!mgr) return;
    mgr.register('j', () => setIndex((i) => Math.min(POSTS.length - 1, i + 1)), { info: { keys: ['j'], description: 'Bài tiếp theo' } });
    mgr.register('k', () => setIndex((i) => Math.max(0, i - 1)), { info: { keys: ['k'], description: 'Bài trước' } });
    mgr.register('o', () => openModal(), { info: { keys: ['o'], description: 'Mở bài đang chọn' } });
  };

  function openModal() {
    const mgr = mgrRef.current;
    if (!mgr) return;
    setModal(true);
    mgr.pushLayer();
    addRef.current('mở modal: lớp mới, j/k/o của trang tạm tắt', 'muted');
    mgr.register('ESCAPE', () => closeModal());
    mgr.register('j', () => addRef.current('j trong modal: chỉ lớp modal nhận'));
  }

  function closeModal() {
    setModal(false);
    mgrRef.current?.popLayer();
    addRef.current('đóng modal: gỡ lớp modal, bật lại lớp trang', 'muted');
  }

  useEffect(() => {
    const mgr = createShortcutManager({ onError: (e, key) => addRef.current(`lỗi trong phím ${key}: ${String(e)}`, 'err') });
    mgrRef.current = mgr;
    const off = mgr.subscribe(() => {
      setLayers(mgr.snapshot());
      setHelpRows(mgr.helpEntries());
    });
    registerPage();
    // "?" là Shift + "/": thêm điều kiện Shift, và giữ qua mọi lần chuyển trang.
    mgr.register('SLASH', () => setHelp((h) => !h), {
      filter: (e) => !!e.shiftKey,
      persistOnTransition: true,
      info: { keys: ['?'], description: 'Bật/tắt bảng phím tắt' },
    });
    const detach = mgr.attach({
      addEventListener: (t, f) => document.addEventListener(t, f as unknown as EventListener),
      removeEventListener: (t, f) => document.removeEventListener(t, f as unknown as EventListener),
    });
    const logKeys = (e: KeyboardEvent) => {
      if (e.key.length === 1 || e.key === 'Escape') {
        const k = e as unknown as KeyEventLike;
        addRef.current(`keydown "${e.key}"${k.repeat ? ' (giữ phím)' : ''}${e.defaultPrevented ? ': có phím tắt nhận' : ''}`, e.defaultPrevented ? 'ok' : 'muted');
      }
    };
    document.addEventListener('keydown', logKeys);
    return () => {
      off();
      detach();
      document.removeEventListener('keydown', logKeys);
      mgrRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function navigate() {
    mgrRef.current?.navigate();
    addRef.current('chuyển trang: gỡ phím tắt không có persistOnTransition', 'warn');
  }

  return (
    <div className='page ks-demo'>
      <h1>Phím tắt theo lớp</h1>
      <p className='hint'>
        Bấm vào khung này rồi thử <kbd>j</kbd> <kbd>k</kbd> <kbd>o</kbd> <kbd>?</kbd>. Gõ trong ô nhập thì phím tắt bỏ qua; <kbd>Esc</kbd> chỉ được nghe khi ô trống.
      </p>
      <div className='toolbar'>
        <input className='ks-input' placeholder='Gõ thử "jjj" ở đây' aria-label='Ô nhập thử' />
        <button className='btn' onClick={navigate}>
          Chuyển trang (SPA)
        </button>
        <button className='btn' onClick={registerPage}>
          Đăng ký lại j/k/o
        </button>
      </div>
      <ol className='ks-feed'>
        {POSTS.map((p, i) => (
          <li key={p} className={i === index ? 'on' : ''}>
            {p}
          </li>
        ))}
      </ol>
      <div className='ks-layers'>
        {layers.map((l, i) => (
          <div key={i} className='card ks-layer'>
            <b>{i === 0 ? 'Lớp trang' : `Lớp modal ${i}`}</b>
            {l.length === 0 && <span className='muted'>trống</span>}
            {l.map((t, j) => (
              <span key={j} className={t.listening ? 'ks-key live' : 'ks-key'}>
                {t.key}
              </span>
            ))}
          </div>
        ))}
      </div>
      {help && (
        <div className='card ks-help'>
          <b>Phím tắt (chỉ lấy từ lớp trang)</b>
          {helpRows.map((r) => (
            <div key={r.description}>
              <kbd>{r.keys.join(' ')}</kbd> {r.description}
            </div>
          ))}
        </div>
      )}
      {modal && (
        <div className='ks-backdrop' role='dialog' aria-modal='true' aria-label='Bài viết'>
          <div className='card ks-modal'>
            <h2>{POSTS[index]}</h2>
            <p className='hint'>Bấm j: chỉ handler của modal chạy. Esc để đóng.</p>
            <button className='btn' onClick={closeModal}>
              Đóng
            </button>
          </div>
        </div>
      )}
      <div className='toolbar'>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <Log lines={lines} />
    </div>
  );
}
