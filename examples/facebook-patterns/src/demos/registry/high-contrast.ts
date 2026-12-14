import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'high-contrast',
  title: 'Phát hiện chế độ tương phản cao',
  desc: 'forced-colors, -ms-high-contrast và phép đo viền hai màu; ký tự dự phòng khi ảnh nền bị bỏ',
  order: 140,
  load: () => import('../HighContrastDemo'),
} satisfies DemoRegistration;
