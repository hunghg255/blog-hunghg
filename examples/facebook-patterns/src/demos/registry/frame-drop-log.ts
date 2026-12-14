import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'frame-drop-log',
  title: 'Log rớt khung hình',
  desc: 'Đếm khung, xếp lần rớt theo cỡ, trừ thời gian tạm dừng',
  order: 263,
  load: () => import('../FrameDropLogDemo'),
} satisfies DemoRegistration;
