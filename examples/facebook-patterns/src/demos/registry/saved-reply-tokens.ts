import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'saved-reply-tokens',
  title: 'Câu trả lời mẫu có ô điền',
  desc: 'Ô {{tên}} là khối liền khi soạn, thay an toàn khi gửi',
  order: 281,
  load: () => import('../ReplyTokensDemo'),
} satisfies DemoRegistration;
