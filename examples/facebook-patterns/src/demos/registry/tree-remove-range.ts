import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'tree-remove-range',
  title: 'Xoá vùng chọn trong cây khối',
  desc: 'Backspace qua khối cha trong Draft.js làm lệch con trỏ anh em, và bản sửa',
  order: 225,
  load: () => import('../TreeRemoveRangeDemo'),
} satisfies DemoRegistration;
