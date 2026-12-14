import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'field-loader',
  title: 'Tải bảng theo từng ô',
  desc: 'Xin đúng ô đang hiện, gộp thành request hàng × cột, lô theo số cột, giữ object ổn định cho React.memo',
  order: 168,
  load: () => import('../FieldLoaderDemo'),
} satisfies DemoRegistration;
