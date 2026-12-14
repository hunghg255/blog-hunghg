import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'fit-ellipsis',
  title: 'Cắt chữ nhiều dòng bằng tìm nhị phân',
  desc: 'Tìm số từ giữ lại theo chiều cao đo được, nút này sang nút khác',
  order: 259,
  load: () => import('../FitEllipsisDemo'),
} satisfies DemoRegistration;
