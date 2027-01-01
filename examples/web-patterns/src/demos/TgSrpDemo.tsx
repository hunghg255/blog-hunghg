import { useState } from 'react';
import { answerChallenge, createVerifier, startServer, toBytes, type Account } from '../lib/tgSrp';
import { Log, Stat, useLog } from './shared';

const short = (value: bigint | Uint8Array) => {
  const bytes = typeof value === 'bigint' ? toBytes(value) : value;
  return `${Array.from(bytes.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('')}…`;
};

export default function TgSrpDemo() {
  const [password, setPassword] = useState('mưa rào tháng bảy');
  const [account, setAccount] = useState<Account>();
  const [attempt, setAttempt] = useState('mưa rào tháng bảy');
  const [busy, setBusy] = useState(false);
  const [times, setTimes] = useState({ signUp: 0, signIn: 0 });
  const [recorded, setRecorded] = useState<{ A: bigint; M1: Uint8Array }>();
  const { lines, add } = useLog(14);

  const work = (job: () => Promise<void>) => async () => {
    setBusy(true);
    try {
      await job();
    } finally {
      setBusy(false);
    }
  };

  const signUp = work(async () => {
    const startedAt = performance.now();
    const next = await createVerifier(password);
    setTimes((t) => ({ ...t, signUp: performance.now() - startedAt }));
    setAccount(next);
    setRecorded(undefined);
    add(`server lưu: salt ${short(next.salt)} và verifier ${short(next.verifier)}`, 'ok');
  });

  const signIn = work(async () => {
    if (!account) return;
    const startedAt = performance.now();
    const server = await startServer(account);
    add(`server → máy bạn: salt, B = ${short(server.B)}`);
    const answer = await answerChallenge(attempt, account, server.B);
    add(`máy bạn → server: A = ${short(answer.A)}, M1 = ${short(answer.M1)}`);
    const ok = await server.check(answer.A, answer.M1);
    setTimes((t) => ({ ...t, signIn: performance.now() - startedAt }));
    if (ok) setRecorded(answer);
    add(ok ? 'server: bằng chứng đúng, cho vào' : 'server: bằng chứng sai', ok ? 'ok' : 'err');
  });

  const replay = work(async () => {
    if (!account || !recorded) return;
    const server = await startServer(account);
    add(`kẻ nghe lén gửi lại A = ${short(recorded.A)}, M1 = ${short(recorded.M1)}`, 'warn');
    add((await server.check(recorded.A, recorded.M1)) ? 'server: cho vào (hỏng!)' : 'server: B lần này khác, bằng chứng cũ vô dụng', 'ok');
  });

  return (
    <div className='page'>
      <h1>Đăng nhập mà không gửi mật khẩu</h1>
      <p className='hint'>Cả "server" và "máy bạn" đều chạy trong trang này. Dòng log là toàn bộ những gì đi qua mạng. Đừng gõ mật khẩu thật.</p>
      <div className='toolbar'>
        <input type='text' value={password} onChange={(e) => setPassword(e.target.value)} style={{ maxWidth: 220 }} aria-label='Mật khẩu đăng ký' />
        <button onClick={() => void signUp()} disabled={busy || !password}>
          1. Đặt mật khẩu
        </button>
      </div>
      <div className='toolbar'>
        <input type='text' value={attempt} onChange={(e) => setAttempt(e.target.value)} style={{ maxWidth: 220 }} aria-label='Mật khẩu đăng nhập' />
        <button className='primary' onClick={() => void signIn()} disabled={busy || !account}>
          2. Đăng nhập
        </button>
        <button onClick={() => void replay()} disabled={busy || !recorded}>
          3. Kẻ nghe lén dùng lại
        </button>
      </div>
      <div className='stats'>
        <Stat label='tạo verifier (100.000 vòng băm)' value={times.signUp ? `${Math.round(times.signUp)}ms` : '–'} />
        <Stat label='một lần đăng nhập, cả hai phía' value={times.signIn ? `${Math.round(times.signIn)}ms` : '–'} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
