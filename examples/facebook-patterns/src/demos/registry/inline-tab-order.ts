import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'inline-tab-order',
  title: 'Thứ tự Tab cho popover',
  desc: 'Popover render ở cuối trang nhưng Tab đi như thể nó nằm ngay sau nút mở, kèm aria-owns',
  order: 146,
  load: () => import('../InlineTabOrderDemo'),
} satisfies DemoRegistration;
