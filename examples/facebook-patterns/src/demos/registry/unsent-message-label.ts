import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'unsent-message-label',
  title: 'Tên trong dòng đã thu hồi tin nhắn',
  desc: 'Một thứ tự chọn tên cho khung chat và dòng xem trước',
  order: 287,
  load: () => import('../UnsentLabelDemo'),
} satisfies DemoRegistration;
