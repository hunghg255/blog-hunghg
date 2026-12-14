import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'entity-removal',
  title: 'Xoá chữ quanh link và nhắc tên',
  desc: 'MUTABLE sửa như chữ, IMMUTABLE xoá cả cục, SEGMENTED xoá từng từ, cắt ngang mép thì thực thể thành chữ thường',
  order: 156,
  load: () => import('../EntityRemovalDemo'),
} satisfies DemoRegistration;
