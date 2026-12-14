import { useState } from 'react';
import { displayWidth, installConsoleWarning, legacyPlainLines, legacySupportsStyles, plainLines, shouldWarn, type WarningText } from '../lib/consoleWarning';
import { Log, Stat, useLog } from './shared';

const TEXTS: Array<{ label: string; locale: string; text: WarningText }> = [
  {
    label: 'Tiếng Việt',
    locale: 'vi',
    text: {
      title: 'Dừng lại!',
      body: 'Đây là công cụ của trình duyệt dành cho nhà phát triển. Nếu có người bảo bạn sao chép rồi dán một đoạn mã vào đây để mở tính năng ẩn hay xem trộm tài khoản người khác, đó là lừa đảo: đoạn mã đó sẽ cho họ quyền vào tài khoản của bạn.',
      more: 'Đọc thêm ở trang trợ giúp về Self-XSS của trang web.',
    },
  },
  {
    label: '日本語 (không có dấu cách)',
    locale: 'ja',
    text: {
      title: 'ストップ！',
      body: 'これは開発者向けのブラウザー機能です。誰かにここへ何かを貼り付けるよう言われた場合、それは詐欺で、あなたのアカウントが乗っ取られる恐れがあります。',
      more: '詳しくはヘルプページをご覧ください。',
    },
  },
  {
    label: 'English (bản dài)',
    locale: 'en',
    text: {
      title: 'Stop!',
      body: "This is a browser feature intended for developers. If someone told you to copy and paste something here to enable a hidden feature, unlock free coins, or get into somebody else's account, it is a scam and pasting it will give them access to your account, your messages, your photos and your payment methods. Close this window, do not paste anything you do not fully understand, and report the person who sent you the code so that we can protect other people who might receive the same message from them today.",
      more: 'See the Self-XSS help page for more.',
    },
  },
];

const BROWSERS: Array<{ label: string; win: { chrome?: unknown; safari?: unknown } }> = [
  { label: 'Chrome', win: { chrome: {} } },
  { label: 'Safari', win: { safari: {} } },
  { label: 'Firefox', win: {} },
];

export default function ConsoleWarningDemo() {
  const { lines, add, clear } = useLog();
  const [lang, setLang] = useState(0);
  const [browser, setBrowser] = useState(2);
  const [legacy, setLegacy] = useState(true);
  const { text, locale } = TEXTS[lang];

  const legacyStyled = legacySupportsStyles(BROWSERS[browser].win);
  let plain: string[] | null = null;
  let crash: string | null = null;
  try {
    plain = legacy ? legacyPlainLines(text.body, undefined, text.more) : plainLines(text, { locale });
  } catch (e) {
    crash = `${(e as Error).constructor.name}: ${(e as Error).message}`;
  }
  const widest = plain ? Math.max(...plain.map(displayWidth)) : 0;
  const host = location.hostname || 'localhost';

  return (
    <div className='page'>
      <p className='hint'>
        Xem trước cảnh báo in ra console. Nhánh ASCII là thứ bản gốc in khi không thấy `window.chrome` hay `window.safari`. Bấm "In ra
        console thật" rồi mở DevTools để xem bản có CSS.
      </p>
      <div className='toolbar'>
        {TEXTS.map((t, i) => (
          <button key={t.label} className={'btn' + (i === lang ? ' active' : '')} onClick={() => setLang(i)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className='toolbar'>
        <span className='muted'>Trình duyệt giả</span>
        {BROWSERS.map((b, i) => (
          <button key={b.label} className={'btn' + (i === browser ? ' active' : '')} onClick={() => setBrowser(i)}>
            {b.label}
          </button>
        ))}
        <button className={'btn' + (legacy ? ' active' : '')} onClick={() => setLegacy((v) => !v)}>
          {legacy ? 'Đang xem ASCII bản gốc' : 'Đang xem ASCII bản mới'}
        </button>
        <button
          className='btn'
          onClick={() => {
            installConsoleWarning(console, text, { locale });
            installConsoleWarning(console, text, { locale, plain: true });
            add('Đã in cả bản có CSS và bản chữ thường vào console của trang này', 'ok');
          }}
        >
          In ra console thật
        </button>
        <button className='btn' onClick={clear}>
          Xoá log
        </button>
      </div>
      <div className='log'>
        <div className={legacyStyled ? 'ok' : 'warn'}>
          Bản gốc ở {BROWSERS[browser].label}: {legacyStyled ? 'in bản có CSS' : 'rơi vào nhánh ASCII (dù trình duyệt hiểu %c)'} · bản mới: in
          bản có CSS
        </div>
        <div className='muted'>
          Trang này ({host}) {shouldWarn({ isTop: window.top === window, hostname: host }, [host]) ? 'có' : 'không'} in cảnh báo nếu danh sách tên
          miền là [{host}]; với [{'example.com'}] thì {shouldWarn({ isTop: true, hostname: host }, ['example.com']) ? 'có' : 'không'}.
        </div>
      </div>
      <div style={{ border: '1px solid #8884', borderRadius: 6, padding: 8, margin: '8px 0' }}>
        <div style={{ fontSize: 32, fontWeight: 700, color: '#e41e3f', WebkitTextStroke: '1px #000' }}>{text.title}</div>
        <div style={{ fontSize: 14 }}>{text.body}</div>
        <div style={{ fontSize: 14 }} className='muted'>
          {text.more}
        </div>
      </div>
      {crash ? (
        <div className='log'>
          <div className='err'>Bản gốc ném lỗi khi ghép hình và chữ: {crash}</div>
        </div>
      ) : (
        <pre style={{ overflowX: 'auto', fontSize: 12, lineHeight: 1.3, border: '1px solid #8884', borderRadius: 6, padding: 8 }}>{plain!.join('\n')}</pre>
      )}
      <div className='stats'>
        <Stat label='Số dòng ASCII' value={plain ? plain.length : '–'} />
        <Stat label='Dòng dài nhất (ô)' value={plain ? widest : '–'} />
        <Stat label='Kết quả' value={crash ? 'ném lỗi' : widest > 80 ? 'tràn ngang' : 'vừa'} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
