import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-signal',
  title: 'Telegram #82: Signal: đổi 60 lần, render 1 lần',
  desc: 'Thanh tua chạy mỗi khung mà component cha không render lại',
  order: 182,
  load: () => import('../TgSignalDemo'),
} satisfies DemoRegistration;
