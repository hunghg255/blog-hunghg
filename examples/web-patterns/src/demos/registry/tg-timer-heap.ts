import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-timer-heap',
  title: 'Telegram #72: Nghìn hẹn giờ, một setTimeout',
  desc: 'Dời hẹn giờ trên heap 4 con so với setTimeout thật',
  order: 172,
  load: () => import('../TgTimerHeapDemo'),
} satisfies DemoRegistration;
