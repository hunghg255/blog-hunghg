import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'path-field-parser',
  title: 'Đọc trường theo đường dẫn',
  desc: 'nullable với required, không biến dữ liệu sai thành false, không bỏ số 0',
  order: 293,
  load: () => import('../FieldParserDemo'),
} satisfies DemoRegistration;
