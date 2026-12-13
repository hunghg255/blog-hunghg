import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'portable-video',
  title: 'Một video, nhiều chỗ hiển thị',
  desc: 'Dời một thẻ video giữa các vị trí mà không phát lại từ đầu, giữ chỗ đã gỡ thêm 10 giây',
  order: 150,
  load: () => import('../PortableVideoDemo'),
} satisfies DemoRegistration;
