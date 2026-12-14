import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'element-resize',
  title: 'Theo dõi kích thước bằng iframe ẩn',
  desc: 'Mẹo iframe phủ kín trước khi có ResizeObserver, gộp sự kiện về một lần mỗi khung hình',
  order: 141,
  load: () => import('../ElementResizeDemo'),
} satisfies DemoRegistration;
