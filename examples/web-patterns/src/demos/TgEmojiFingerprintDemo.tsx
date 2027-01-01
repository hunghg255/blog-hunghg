import { useRef, useState } from 'react';
import { EMOJI, TOY_G, commit, fingerprint, grind, powMod, randomSecret } from '../lib/tgEmojiFingerprint';
import { Log, Stat, useLog } from './shared';
import './TgEmojiFingerprintDemo.css';

export default function TgEmojiFingerprintDemo() {
  const [count, setCount] = useState(2);
  const [view, setView] = useState({ alice: '', bob: '', attacked: false });
  const [tries, setTries] = useState(0);
  const [busy, setBusy] = useState(false);
  const stop = useRef(false);
  const { lines, add, clear } = useLog(12);

  const honest = () => {
    clear();
    const a = randomSecret();
    const b = randomSecret();
    const A = powMod(TOY_G, a);
    const B = powMod(TOY_G, b);
    setTries(0);
    setView({ alice: fingerprint(powMod(B, a), A, count), bob: fingerprint(powMod(A, b), A, count), attacked: false });
    add('không ai đứng giữa: hai máy tính ra cùng một khoá', 'ok');
  };

  const attack = async (withCommit: boolean) => {
    clear();
    setBusy(true);
    stop.current = false;
    const a = randomSecret();
    const A = powMod(TOY_G, a);
    const b = randomSecret();
    const fake = randomSecret();
    const fakePublic = powMod(TOY_G, fake); // kẻ đứng giữa đóng vai người gọi với Bình
    const bob = fingerprint(powMod(fakePublic, b), fakePublic, count);
    add(`Mallory bắt tay với Bình, màn hình Bình sẽ hiện ${bob}`);

    if (withCommit) {
      add(`An chỉ gửi mã băm ${commit(A).toString(16).slice(0, 8)}…, chưa gửi A`);
      const chosen = randomSecret();
      const M = powMod(TOY_G, chosen);
      add('Mallory phải chốt số của mình NGAY, chưa biết A nên chưa tính được emoji nào');
      const alice = fingerprint(powMod(M, a), A, count);
      setTries(1);
      setView({ alice, bob, attacked: true });
      add(`An mở A. Màn hình An hiện ${alice}`, alice === bob ? 'err' : 'ok');
      add(alice === bob ? 'trùng do may mắn!' : 'hai dãy khác nhau: đọc cho nhau nghe là lộ', alice === bob ? 'err' : 'ok');
      setBusy(false);
      return;
    }

    add('An gửi thẳng A. Mallory biết A nên thử số của mình cho tới khi khớp…', 'warn');
    setView({ alice: '…', bob, attacked: true });
    const search = grind(A, bob, count);
    for (;;) {
      const step = search.next();
      if (step.done) {
        const alice = fingerprint(powMod(powMod(TOY_G, step.value.secret), a), A, count);
        setTries(step.value.tries);
        setView({ alice, bob, attacked: true });
        add(`khớp sau ${step.value.tries.toLocaleString('vi-VN')} lần thử. Hai người đọc emoji cho nhau nghe và tưởng là an toàn`, 'err');
        break;
      }
      setTries(step.value);
      await new Promise((resolve) => setTimeout(resolve));
      if (stop.current) {
        add('đã dừng');
        break;
      }
    }
    setBusy(false);
  };

  return (
    <div className='page'>
      <h1>Hai người đọc emoji cho nhau nghe</h1>
      <p className='hint'>
        Khoá ở đây nhỏ và bảng chỉ có {EMOJI.length} emoji, để tấn công xong trong vài giây. Telegram dùng 333 emoji và bốn ô.
      </p>
      <div className='toolbar'>
        <label className='switch'>
          Số emoji
          <select value={count} onChange={(e) => setCount(Number(e.target.value))} disabled={busy}>
            <option value={1}>1</option>
            <option value={2}>2</option>
            <option value={3}>3</option>
          </select>
        </label>
        <button onClick={honest} disabled={busy}>
          Gọi bình thường
        </button>
        <button className='primary' onClick={() => void attack(false)} disabled={busy}>
          Tấn công, không cam kết
        </button>
        <button onClick={() => void attack(true)} disabled={busy}>
          Tấn công, có cam kết
        </button>
        {busy && <button onClick={() => (stop.current = true)}>Dừng</button>}
      </div>
      <div className='tgef-screens'>
        <div className='card'>
          <span className='muted'>Máy An</span>
          <div className='tgef-emoji'>{view.alice || '–'}</div>
        </div>
        <div className='card'>
          <span className='muted'>Máy Bình</span>
          <div className='tgef-emoji'>{view.bob || '–'}</div>
        </div>
      </div>
      <div className='stats'>
        <Stat label='số lần Mallory thử' value={tries.toLocaleString('vi-VN')} />
        <Stat label='số dãy có thể có' value={(EMOJI.length ** count).toLocaleString('vi-VN')} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
