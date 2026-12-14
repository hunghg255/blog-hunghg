import type { DemoRegistration } from '../../demoRegistry';

export default {
  route: 'token-request',
  title: 'Gắn token chống CSRF đúng chỗ',
  desc: 'Token POST trong thân, token đọc trong query, chỉ miền của mình, chặn ../ trên chuỗi gốc',
  order: 173,
  load: () => import('../TokenRequestDemo'),
} satisfies DemoRegistration;
