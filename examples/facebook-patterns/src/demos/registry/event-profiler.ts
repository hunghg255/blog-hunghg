import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'event-profiler',
  title: 'Đo độ trễ một cú click',
  desc: 'Chờ luồng chính, chạy handler, chờ khung hình, lấy mẫu có trọng số',
  order: 171,
  load: () => import('../EventProfilerDemo'),
} satisfies DemoRegistration;
