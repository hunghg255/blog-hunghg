import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-factor-pq',
  title: 'Telegram #74: Tách một số 62 bit',
  desc: 'Rho của Pollard, và việc gộp 128 lần gcd thành một',
  order: 174,
  load: () => import('../TgFactorDemo'),
} satisfies DemoRegistration;
