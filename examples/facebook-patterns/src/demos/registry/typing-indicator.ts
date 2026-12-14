import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'typing-indicator',
  title: 'Đang nhập... trong chat',
  desc: 'Bộ hẹn giờ lười 7 giây, chờ 1 giây mới báo server, chỉ gửi khi trạng thái đổi',
  order: 122,
  load: () => import('../TypingIndicatorDemo'),
} satisfies DemoRegistration;
