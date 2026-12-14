import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'fullscreen-controller',
  title: 'Điều khiển toàn màn hình cho trình phát video',
  desc: 'Dò hỗ trợ bằng boolean chứ không phải typeof function, nghe một tên sự kiện, bắt Promise bị từ chối và đếm người nghe để gắn listener khi cần',
  order: 322,
  load: () => import('../FullscreenDemo'),
} satisfies DemoRegistration;
