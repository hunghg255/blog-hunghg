import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'pano-limits',
  title: 'Giới hạn góc nhìn ảnh 360 không trọn vòng',
  desc: 'Tính giới hạn từ vùng cắt GPano rồi kẹp hướng nhìn',
  order: 219,
  load: () => import('../PanoLimitsDemo'),
} satisfies DemoRegistration;
