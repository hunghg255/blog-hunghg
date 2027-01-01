import { useState } from 'react';
import { brentRho, simpleRho, trialDivision } from '../lib/tgFactor';
import { Bars, breathe, num, useRun, type Bar } from './tgPerf';

function isPrime(n: number) {
  for (let d = 3; d * d <= n; d += 2) if (n % d === 0) return false;
  return n % 2 === 1;
}
function randomPrime() {
  for (;;) {
    const n = 2 ** 30 + Math.floor(Math.random() * 2 ** 30);
    if (isPrime(n)) return BigInt(n);
  }
}
const ROUNDS = 12;
const TRIES = 2_000_000;

export default function TgFactorDemo() {
  const [last, setLast] = useState<{ n: bigint; p: bigint; q: bigint }>();
  const [bars, setBars] = useState<Bar[]>([]);
  const [info, setInfo] = useState('');
  const { button } = useRun(async () => {
    const totals = { simple: 0, brent: 0, simpleGcds: 0, brentGcds: 0 };
    let n = 0n;
    for (let i = 0; i < ROUNDS; i++) {
      const p = randomPrime();
      n = p * randomPrime();
      const t0 = performance.now();
      const simple = simpleRho(n);
      const t1 = performance.now();
      const brent = brentRho(n);
      totals.simple += t1 - t0;
      totals.brent += performance.now() - t1;
      totals.simpleGcds += simple.gcds;
      totals.brentGcds += brent.gcds;
      setLast({ n, p: brent.factor, q: n / brent.factor });
      await breathe();
    }
    const start = performance.now();
    trialDivision(n, TRIES);
    const perDivision = (performance.now() - start) / TRIES;
    const estimated = (perDivision * 1.5 * 2 ** 30) / 2;
    setBars([
      { label: 'rho, gcd mỗi bước', value: totals.simple / ROUNDS },
      { label: 'Brent, gộp 128', value: totals.brent / ROUNDS, tone: 'ok' },
    ]);
    setInfo(
      `Số lần gcd trung bình: ${num(totals.simpleGcds / ROUNDS)} so với ${num(totals.brentGcds / ROUNDS)}. Chia thử tới khi trúng: ước tính ${num(estimated / 1000, 1)} giây, suy từ ${num(TRIES)} phép chia đo thật.`,
    );
  });

  return (
    <div className='page'>
      <h1>Tách một số 62 bit</h1>
      <p className='hint'>Mỗi lần đo lấy {ROUNDS} cặp số nguyên tố ngẫu nhiên, nhân chúng lại, rồi bắt thuật toán tìm ngược.</p>
      <div className='toolbar'>{button('Tách ngẫu nhiên và đo')}</div>
      {last && (
        <p className='card' style={{ fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
          {String(last.n)} = <b>{String(last.p)}</b> × <b>{String(last.q)}</b>
        </p>
      )}
      {bars.length > 0 && <Bars bars={bars} title='Trung bình mỗi số' />}
      {info && <p className='hint'>{info}</p>}
    </div>
  );
}
