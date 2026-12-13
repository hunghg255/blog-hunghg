import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'natural-sort',
  title: 'Sắp xếp tự nhiên',
  desc: 'Cắt đoạn số và chữ, so từng đoạn; cache không xoá và khoá trùng ở bản gốc; Intl.Collator numeric',
  order: 126,
  load: () => import('../NaturalSortDemo'),
} satisfies DemoRegistration;
