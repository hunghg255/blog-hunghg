import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-wasm-recycle',
  title: 'Telegram #29: Bộ nhớ WASM không co lại, nên phải thay cả máy',
  desc: 'Thay instance WASM để trả bộ nhớ',
  order: 129,
  load: () => import('../TgWasmRecyclerDemo'),
} satisfies DemoRegistration;
