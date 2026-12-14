import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'normalize-wheel',
  title: 'Chuẩn hoá cuộn chuột',
  desc: 'Gom ba đời sự kiện cuộn về spin và pixel, một lỗi dấu với delta nhỏ hơn 1, gom delta theo khung hình và nhả khi chạm mép',
  order: 114,
  load: () => import('../WheelNormalizeDemo'),
} satisfies DemoRegistration;
