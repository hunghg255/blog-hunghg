import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'interaction-count',
  title: 'Đếm tương tác đang diễn ra trên video',
  desc: 'Mỗi nơi báo bắt đầu/kết thúc theo tên, Set gộp trùng, dọn lúc unmount, còn tương tác thì không ẩn',
  order: 208,
  load: () => import('../InteractionCounterDemo'),
} satisfies DemoRegistration;
