import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'view-state-url',
  title: 'Trạng thái màn hình trong URL, hai chiều',
  desc: 'Ghi và đọc lại toàn bộ trạng thái Messenger, giữ tham số lạ, lọc dữ liệu xấu',
  order: 185,
  load: () => import('../ViewStateUrlDemo'),
} satisfies DemoRegistration;
