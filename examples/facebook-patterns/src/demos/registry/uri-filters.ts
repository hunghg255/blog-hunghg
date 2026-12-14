import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'uri-filters',
  title: 'Bộ lọc viết lại host',
  desc: 'Mọi URL đi qua chuỗi bộ lọc lúc đổi thành chuỗi: gom host chat, ép https, đổi tên miền',
  order: 205,
  load: () => import('../UriFiltersDemo'),
} satisfies DemoRegistration;
