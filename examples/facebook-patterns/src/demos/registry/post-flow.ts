import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'post-flow',
  title: 'Log luồng đăng bài có video',
  desc: 'Gộp trạng thái từng video, ghi mỗi sự kiện của luồng một lần, rời trang thì ghi huỷ',
  order: 248,
  load: () => import('../PostFlowDemo'),
} satisfies DemoRegistration;
