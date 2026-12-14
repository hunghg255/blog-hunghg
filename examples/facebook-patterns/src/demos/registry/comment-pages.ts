import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'comment-pages',
  title: 'Trang bình luận có cờ ẩn hiện',
  desc: 'Lật trang đã tải sẵn thay vì gọi lại server, bình luận mới tính vào số đếm',
  order: 240,
  load: () => import('../CommentPagesDemo'),
} satisfies DemoRegistration;
