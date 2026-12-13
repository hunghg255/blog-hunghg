import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'intersection-fallback',
  title: 'IntersectionObserver dự phòng',
  desc: 'Tự tính hình giao bằng scroll, resize, MutationObserver và throttle, đặt cạnh bản gốc để so',
  order: 152,
  load: () => import('../IntersectionFallbackDemo'),
} satisfies DemoRegistration;
