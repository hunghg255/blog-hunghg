import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-liquid-glass',
  title: 'Telegram #91: Kính lỏng bằng một shader',
  desc: 'Khúc xạ thật ở mép, kéo được, chỉnh được',
  order: 191,
  load: () => import('../TgLiquidGlassDemo'),
} satisfies DemoRegistration;
