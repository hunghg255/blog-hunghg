import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-css-contain',
  title: 'Telegram #66: Đổi một tin trong 3.000 tin',
  desc: 'Đo thật giá của contain và content-visibility',
  order: 166,
  load: () => import('../TgContainDemo'),
} satisfies DemoRegistration;
