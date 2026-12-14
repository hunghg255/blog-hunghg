import { useMemo, useState } from 'react';
import { ExplicitDispatcher } from '../lib/explicitDispatcher';
import { Log, Stat, useLog } from './shared';

type Action = { type: 'add'; item: string };

function build(strict: boolean, log: (t: string, tone?: 'ok' | 'warn' | 'err' | 'muted') => void) {
  const d = new ExplicitDispatcher<Action>({ strict, onSkippedWait: (id) => log(`waitFor ${id}: store này chưa đăng ký, coi như xong mà không cập nhật`, 'err') });
  const s = { cart: [] as string[], suggest: '', notice: 0 };
  const cart = { token: d.register((a) => (s.cart.push(a.item), log('Giỏ hàng xử lý action', 'ok')), 'Cart') };
  const suggest = {
    token: d.register(() => {
      d.waitFor([cart.token]);
      s.suggest = `gợi ý dựa trên ${s.cart.length} món`;
      log('Gợi ý xử lý action (sau Giỏ hàng)', 'ok');
    }, 'Suggest'),
  };
  const notice = { token: d.register(() => (s.notice++, log('Thông báo xử lý action', 'ok')), 'Notice') };
  return { d, s, cart, suggest, notice };
}

export default function ExplicitDispatcherDemo() {
  const { lines, add, clear } = useLog(30);
  const [strict, setStrict] = useState(true);
  const [ver, setVer] = useState(0);
  const sys = useMemo(() => build(strict, add), [strict, add, ver]);
  const [, force] = useState(0);
  const [mounted, setMounted] = useState<{ cart: boolean; suggest: boolean }>({ cart: false, suggest: false });

  const mount = (which: 'cart' | 'suggest') => {
    if (which === 'cart') sys.d.explicitlyRegister(sys.cart);
    else sys.d.explicitlyRegister(sys.suggest);
    setMounted((m) => ({ ...m, [which]: true }));
    add(`hiện khung ${which === 'cart' ? 'Giỏ hàng' : 'Gợi ý'}: đăng ký store của nó`, 'muted');
  };
  const reset = (nextStrict: boolean) => {
    setStrict(nextStrict);
    setVer((v) => v + 1);
    setMounted({ cart: false, suggest: false });
    clear();
  };

  return (
    <div className='page'>
      <p className='hint'>Ba store đã nạp: Giỏ hàng, Gợi ý (chờ Giỏ hàng) và Thông báo. Ở chế độ strict, store chỉ nhận action khi khung dùng nó đã hiện.</p>
      <div className='toolbar'>
        <button className='btn' onClick={() => mount('cart')} disabled={mounted.cart}>
          Hiện Giỏ hàng
        </button>
        <button className='btn' onClick={() => mount('suggest')} disabled={mounted.suggest}>
          Hiện Gợi ý
        </button>
        <button
          className='btn'
          onClick={() => {
            sys.d.dispatch({ type: 'add', item: 'áo' });
            add('dispatch: thêm áo', 'warn');
            force((n) => n + 1);
          }}
        >
          Thêm sản phẩm
        </button>
        <button className={'btn' + (strict ? ' active' : '')} onClick={() => reset(!strict)}>
          {strict ? 'strict: bật' : 'strict: tắt'}
        </button>
      </div>
      <div className='stats'>
        <Stat label='Món trong giỏ' value={sys.s.cart.length} />
        <Stat label='Gợi ý' value={sys.s.suggest || '–'} />
        <Stat label='Callback bị bỏ qua' value={sys.d.skipped} />
      </div>
      <Log lines={lines} />
    </div>
  );
}
