import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'paste-html',
  title: 'Dán HTML vào editor an toàn',
  desc: 'Parse HTML trong document trơ, đổi thẻ và style inline thành block và kiểu chữ, lọc link nguy hiểm',
  order: 149,
  load: () => import('../PasteHtmlDemo'),
} satisfies DemoRegistration;
