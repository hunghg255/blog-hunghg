import { useEffect, useMemo, useRef, useState } from 'react';
import { createKeyHandoff, decryptText, deriveKey, encryptText, exportKey, importKey } from '../lib/tgKeyHandoff';
import { Log, useLog } from './shared';
import './TgKeyHandoffDemo.css';

const PASSCODE = '1234';
const SECRET = 'Tin nhắn riêng: tối nay 7 giờ, chỗ cũ.';
const REASON = { none: 'không có gì để lấy', expired: 'đã quá hạn', 'locked-meanwhile': 'app bị khoá trong lúc đó' };

export default function TgKeyHandoffDemo() {
  const handoff = useMemo(() => createKeyHandoff({ ttlMs: 5000 }), []);
  /** "bộ nhớ" của trang: mất sạch mỗi lần tải lại */
  const keyRef = useRef<CryptoKey | undefined>(undefined);
  const diskRef = useRef<{ salt: Uint8Array<ArrayBuffer>; sealed: string } | undefined>(undefined);
  const [text, setText] = useState<string>();
  const [passcode, setPasscode] = useState('');
  const [busy, setBusy] = useState(true);
  const { lines, add } = useLog(10);

  useEffect(() => {
    let alive = true;
    const setup = async () => {
      if (!crypto.subtle) {
        add('Trang phải chạy trên HTTPS mới có WebCrypto', 'warn');
        return;
      }
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const sealed = await encryptText(await deriveKey(PASSCODE, salt), SECRET);
      if (!alive) return;
      diskRef.current = { salt, sealed };
      setBusy(false);
      add('Trên đĩa chỉ có bản đã mã hoá', 'muted');
    };
    void setup();
    return () => void (alive = false);
  }, [add]);

  const unlock = async () => {
    const disk = diskRef.current;
    if (!disk) return;
    setBusy(true);
    const startedAt = performance.now();
    try {
      const key = await deriveKey(passcode, disk.salt);
      setText(await decryptText(key, disk.sealed));
      keyRef.current = key;
      add(`Mở khoá được, tính khoá mất ${Math.round(performance.now() - startedAt)}ms`, 'ok');
    } catch {
      add('Sai mật mã', 'err');
    }
    setPasscode('');
    setBusy(false);
  };

  /** Giả lập location.reload(): mọi biến trong bộ nhớ biến mất, chỉ kho lưu trữ còn lại. */
  const reload = async (mode: 'handoff' | 'plain' | 'late' | 'locked') => {
    if (!keyRef.current || !diskRef.current) return;
    setBusy(true);
    if (mode !== 'plain') handoff.give(await exportKey(keyRef.current));
    keyRef.current = undefined;
    setText(undefined);
    if (mode === 'locked') handoff.noteLocked();
    if (mode === 'late') add('Tab ngủ 6 giây rồi mới tải lại…', 'muted');
    await new Promise((resolve) => setTimeout(resolve, mode === 'late' ? 6000 : 500));

    const result = handoff.take();
    if (result.key === undefined) {
      add(`Tải lại xong, phải hỏi mật mã: ${REASON[result.reason]}`, 'warn');
    } else {
      keyRef.current = await importKey(result.key);
      setText(await decryptText(keyRef.current, diskRef.current.sealed));
      add('Tải lại xong, vẫn mở khoá. Khoá đã bị xoá khỏi sessionStorage', 'ok');
    }
    setBusy(false);
  };

  return (
    <div className='page tgkh'>
      <h1>Mang khoá giải mã qua một lần tải lại trang</h1>
      <p className='hint'>
        Mật mã là <code>{PASSCODE}</code>. Mở khoá, rồi thử từng kiểu tải lại. "Tải lại" ở đây là giả lập: demo xoá mọi biến trong
        bộ nhớ. Hạn bàn giao trong demo là 5 giây.
      </p>
      <section className='card tgkh-app' data-open={text !== undefined}>
        {text === undefined ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void unlock();
            }}
          >
            <input
              type='password'
              inputMode='numeric'
              autoComplete='off'
              aria-label='Mật mã demo'
              placeholder='Mật mã'
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
            />
            <button className='primary' disabled={busy || !passcode}>
              Mở khoá
            </button>
          </form>
        ) : (
          <p>{text}</p>
        )}
      </section>
      <div className='toolbar'>
        <button disabled={busy || text === undefined} onClick={() => void reload('handoff')}>
          Tải lại, có bàn giao
        </button>
        <button disabled={busy || text === undefined} onClick={() => void reload('plain')}>
          Tải lại thường
        </button>
        <button disabled={busy || text === undefined} onClick={() => void reload('late')}>
          Tải lại quá muộn
        </button>
        <button disabled={busy || text === undefined} onClick={() => void reload('locked')}>
          Tab khác khoá app
        </button>
      </div>
      <Log lines={lines} />
    </div>
  );
}
