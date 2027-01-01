import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-idle-warmup',
  title: 'Telegram #31: Làm nóng trước để lần mở đầu tiên không khựng',
  desc: 'Làm nóng lúc rảnh, tự giãn theo độ khựng',
  order: 131,
  load: () => import('../TgIdleWarmupDemo'),
} satisfies DemoRegistration;
