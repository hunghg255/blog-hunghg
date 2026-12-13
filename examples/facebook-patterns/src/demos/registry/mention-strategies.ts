import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'mention-strategies',
  title: 'Mention không cần @',
  desc: 'Chuỗi chiến lược tìm mention: @ và ＠, tên viết hoa chỉ tìm trong bạn bè, độ dài tối thiểu, bộ nhớ đệm theo chuỗi',
  order: 116,
  load: () => import('../MentionStrategiesDemo'),
} satisfies DemoRegistration;
