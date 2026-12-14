import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'local-typeahead',
  title: 'Chỉ mục typeahead cục bộ',
  desc: 'Chỉ mục ngược từ → id, giao bằng bộ đếm, cache theo tiền tố, đăng ký chờ dữ liệu',
  order: 132,
  load: () => import('../LocalTypeaheadDemo'),
} satisfies DemoRegistration;
