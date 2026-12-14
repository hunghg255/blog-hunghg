import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'graph-retry-policy',
  title: 'Thử lại theo phương thức HTTP',
  desc: 'GET theo cấu hình, POST cần canRetry, DELETE một lần; chặn con trỏ lặp',
  order: 239,
  load: () => import('../GraphRetryDemo'),
} satisfies DemoRegistration;
