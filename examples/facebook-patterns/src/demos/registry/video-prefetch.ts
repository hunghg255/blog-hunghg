import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'video-prefetch',
  title: 'Cache tải trước video',
  desc: 'Tải trước đoạn đầu video, khoá cache bỏ tham số ký, dùng một lần, hết hạn sau 5 giây',
  order: 151,
  load: () => import('../VideoPrefetchDemo'),
} satisfies DemoRegistration;
