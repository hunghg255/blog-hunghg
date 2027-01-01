import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-heavy-gate',
  title: 'Telegram #25: Đang animation thì mọi việc khác phải chờ',
  desc: 'Cổng chờ animation, xả việc theo lô 6ms',
  order: 125,
  load: () => import('../TgHeavyGateDemo'),
} satisfies DemoRegistration;
