import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'merge-comments-video-time',
  title: 'Trộn bình luận theo giây video',
  desc: 'Hai trang bình luận chồng nhau, trộn bằng hai con trỏ và bỏ trùng',
  order: 278,
  load: () => import('../MergeCommentsDemo'),
} satisfies DemoRegistration;
