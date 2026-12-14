import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'props-stringifier',
  title: 'Khoá cache từ props',
  desc: 'Chuỗi canh gác, mảng theo nội dung, object theo danh tính',
  order: 271,
  load: () => import('../PropsStringifierDemo'),
} satisfies DemoRegistration;
