import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'primer',
  title: 'Một bộ lắng nghe cho cả trang',
  desc: 'Link khai báo hành vi bằng rel, data-onclick tải module khi cần, tooltip chỉ hiện nếu chuột còn đó, phát lại click cho vùng chưa hydrate',
  order: 170,
  load: () => import('../PrimerDemo'),
} satisfies DemoRegistration;
