import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'scroll-aware',
  title: 'Giữ chỗ đọc khi chèn nội dung phía trên',
  desc: 'Bọc thao tác sửa DOM, đo chiều cao trước và sau, chỉ cuộn bù khi phần bị sửa nằm phía trên',
  order: 210,
  load: () => import('../ScrollAwareDemo'),
} satisfies DemoRegistration;
