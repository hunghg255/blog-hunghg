import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'optimistic-post',
  title: 'Bài đăng hiện trước khi máy chủ trả lời',
  desc: 'Chọn kiểu chờ theo nội dung, ảnh xem trước bằng object URL, thay bài thật hoặc gỡ và thu hồi URL',
  order: 163,
  load: () => import('../OptimisticPostDemo'),
} satisfies DemoRegistration;
