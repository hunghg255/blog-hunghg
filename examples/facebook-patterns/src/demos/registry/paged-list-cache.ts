import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'paged-list-cache',
  title: 'Cache cho bảng cuộn dài',
  desc: 'Dữ liệu theo id, danh sách id theo query, mỗi dòng một trạng thái; tự xin trang tiếp và chi tiết dòng khi cửa sổ chạm tới',
  order: 158,
  load: () => import('../PagedListDemo'),
} satisfies DemoRegistration;
