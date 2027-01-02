import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-live-view',
  title: 'Telegram #86: Danh sách sống không truy vấn lại',
  desc: 'Phát lại thay đổi vào 10 danh sách trên 100.000 tin',
  order: 186,
  load: () => import('../TgLiveViewDemo'),
} satisfies DemoRegistration;
