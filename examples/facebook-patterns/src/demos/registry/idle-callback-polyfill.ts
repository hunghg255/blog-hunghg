import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'idle-callback-polyfill',
  title: 'requestIdleCallback tự viết',
  desc: 'Polyfill bằng requestAnimationFrame: ngân sách 60 Hz cố định, chạy trước khi vẽ, mảng hàng đợi chỉ dài ra; bản sửa chạy sau frame qua MessageChannel',
  order: 109,
  load: () => import('../IdleCallbackDemo'),
} satisfies DemoRegistration;
