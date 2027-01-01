import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-velocity-carry',
  title: 'Telegram #62: Đổi đích giữa chừng không khựng',
  desc: 'Mang vận tốc cũ sang chuyển động mới rồi để nó tắt dần',
  order: 162,
  load: () => import('../TgVelocityCarryDemo'),
} satisfies DemoRegistration;
