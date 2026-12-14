import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'video-fallback',
  title: 'Dự phòng video khi tab ẩn',
  desc: 'Hết giờ tải ở tab nền chưa phải lỗi, phát lại khi quay lại',
  order: 256,
  load: () => import('../VideoFallbackDemo'),
} satisfies DemoRegistration;
