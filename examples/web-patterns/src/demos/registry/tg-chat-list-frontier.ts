import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tg-chat-list-frontier',
  title: 'Telegram #53: Chỉ hiện tới chỗ chắc chắn',
  desc: 'Danh sách phân trang nhận cập nhật realtime mà không bị chen ngang',
  order: 153,
  load: () => import('../TgChatFrontierDemo'),
} satisfies DemoRegistration;
