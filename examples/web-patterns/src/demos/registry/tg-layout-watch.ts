import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-layout-watch',
  title: 'Telegram #65: Chỉ đo vị trí khi cần',
  desc: '400 emoji động vẽ trên canvas, đếm số lần đo mỗi giây',
  order: 165,
  load: () => import('../TgLayoutWatchDemo'),
} satisfies DemoRegistration;
