import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'promise-retry',
  title: 'Gộp lời gọi và thử lại',
  desc: 'Rate limit dùng chung promise, backoff ×√2, thử lại khi lỗi nhưng dừng khi query đã cũ',
  order: 133,
  load: () => import('../PromiseRetryDemo'),
} satisfies DemoRegistration;
