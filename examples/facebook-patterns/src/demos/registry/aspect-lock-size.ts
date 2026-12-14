import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'aspect-lock-size',
  title: 'Khoá tỉ lệ rộng/cao và điểm ảnh thật',
  desc: 'Ghi đè một chiều, tỉ lệ 0, floor 99,999 thành 99',
  order: 301,
  load: () => import('../AspectLockDemo'),
} satisfies DemoRegistration;
