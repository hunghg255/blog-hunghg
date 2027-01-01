import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-freeform-gradient',
  title: 'Telegram #39: Nền loang màu chỉ với 2.500 điểm ảnh',
  desc: 'Nền loang màu trên canvas 50×50',
  order: 139,
  load: () => import('../TgFreeformGradientDemo'),
} satisfies DemoRegistration;
