import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'selectable-menu-modes',
  title: 'Menu chọn một và chọn nhiều',
  desc: 'select() kiểm mục khoá còn deselect() thì không, chọn một đóng menu kể cả khi bấm mục khoá, getSelection đổi kiểu theo chế độ',
  order: 312,
  load: () => import('../SelectableMenuDemo'),
} satisfies DemoRegistration;
