import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'comment-count-display',
  title: 'Số bình luận đổi ngay mà chuỗi hiển thị không lệch',
  desc: 'Chuỗi đã rút gọn như 1,2K không cộng trừ được nên đứng yên; giữ số và tự định dạng mỗi lần hiển thị',
  order: 319,
  load: () => import('../CommentCountsDemo'),
} satisfies DemoRegistration;
