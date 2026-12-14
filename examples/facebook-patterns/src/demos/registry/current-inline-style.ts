import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'current-inline-style',
  title: 'Nút B sáng hay tắt: kiểu chữ tại con trỏ và kiểu chờ',
  desc: 'Con trỏ lấy ký tự đứng trước, vùng chọn lấy ký tự đầu, kiểu chờ sống qua Enter nhưng mất khi con trỏ di chuyển',
  order: 325,
  load: () => import('../CurrentInlineStyleDemo'),
} satisfies DemoRegistration;
