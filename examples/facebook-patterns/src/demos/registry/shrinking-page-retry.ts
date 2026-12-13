import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'shrinking-page-retry',
  title: 'Phân trang tự chia đôi khi lỗi',
  desc: 'Thử lại cố định 500ms, mỗi lần lỗi giảm limit một nửa',
  order: 235,
  load: () => import('../ShrinkingPageDemo'),
} satisfies DemoRegistration;
