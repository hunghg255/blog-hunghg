import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-strict-dom',
  title: 'Telegram #26: Vá getter để bắt layout thrashing ngay lúc dev',
  desc: 'Bắt layout thrashing bằng getter đã vá',
  order: 126,
  load: () => import('../TgStrictDomDemo'),
} satisfies DemoRegistration;
