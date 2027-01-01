import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-partial-index',
  title: 'Telegram #79: Chỉ mục chỉ chứa tin cần tìm',
  desc: '50 ảnh gần nhất trong 30.000 tin',
  order: 179,
  load: () => import('../TgPartialIndexDemo'),
} satisfies DemoRegistration;
