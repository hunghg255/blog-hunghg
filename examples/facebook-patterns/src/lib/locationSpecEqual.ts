/**
 * So hai cấu hình vùng nhắm mục tiêu quảng cáo theo nghĩa, không theo thứ tự:
 * dùng để biết người dùng có thật sự đổi gì không (bật/tắt nút Lưu, cảnh báo khi rời trang).
 *
 * Viết lại từ adsTargetingLocationAreLocationSpecEqual. `legacy: true` giữ cách cũ:
 * ghim toạ độ gom theo ô làm tròn 3 chữ số thập phân (hai ghim chung ô thì ghim sau đè ghim trước),
 * thiếu đơn vị khác với có đơn vị, `location_types` rỗng một bên là coi như bằng.
 */

export type DistanceUnit = 'mile' | 'kilometer';

export interface KeyedLocation {
  key: string;
  name?: string;
  radius?: number;
  distance_unit?: DistanceUnit;
}

export interface CustomLocation {
  latitude: number;
  longitude: number;
  radius?: number;
  distance_unit?: DistanceUnit;
  name?: string;
}

export interface LocationSpec {
  countries?: string[];
  regions?: KeyedLocation[];
  zips?: KeyedLocation[];
  cities?: KeyedLocation[];
  custom_locations?: CustomLocation[];
  location_types?: string[];
  location_expansion?: { allowed?: boolean };
}

export interface CompareOptions {
  legacy?: boolean;
  /** Đơn vị khi bán kính không ghi đơn vị. Đặt theo API bạn dùng. */
  defaultUnit?: DistanceUnit;
  /** Hai ghim cách nhau không quá chừng này mét thì coi là một chỗ. */
  pinToleranceMeters?: number;
  /** Bán kính chênh không quá chừng này mét thì coi là bằng (sau khi đổi đơn vị). */
  radiusToleranceMeters?: number;
  /** Danh sách rỗng nghĩa là dùng giá trị này (tôi đoán bản gốc cũng hiểu như vậy). */
  defaultLocationTypes?: string[];
  defaultExpansionAllowed?: boolean;
}

const MILE = 1609.344;
const EARTH = 6_371_000;

export function toMeters(radius: number | undefined, unit: DistanceUnit | undefined, defaultUnit: DistanceUnit): number {
  const r = radius ?? 0;
  return (unit ?? defaultUnit) === 'mile' ? r * MILE : r * 1000;
}

/** Khoảng cách xấp xỉ (equirectangular), đủ chính xác cho vài trăm mét. */
export function distanceMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = Math.PI / 180;
  const x = (b.longitude - a.longitude) * rad * Math.cos(((a.latitude + b.latitude) / 2) * rad);
  const y = (b.latitude - a.latitude) * rad;
  return Math.hypot(x, y) * EARTH;
}

/** Khoá ô của bản cũ: làm tròn vĩ độ, kinh độ tới 0,001 độ (khoảng 110 m theo vĩ độ). */
export function legacyCellKey(c: CustomLocation): string {
  return `${Math.round(c.latitude * 1e3)}:${Math.round(c.longitude * 1e3)}`;
}

const sameSet = (a: Iterable<string>, b: Iterable<string>) => {
  const A = new Set(a);
  const B = new Set(b);
  if (A.size !== B.size) return false;
  for (const x of A) if (!B.has(x)) return false;
  return true;
};

const sameRecord = (a: Record<string, unknown[]>, b: Record<string, unknown[]>) => {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => k in b && a[k].length === b[k].length && a[k].every((v, i) => v === b[k][i]));
};

function legacyDiff(a: LocationSpec, b: LocationSpec): string[] {
  const out: string[] = [];
  if ((a.location_expansion ?? {}).allowed != (b.location_expansion ?? {}).allowed) out.push('location_expansion');
  const ta = a.location_types ?? [];
  const tb = b.location_types ?? [];
  if (ta.length && tb.length && !sameSet(ta, tb)) out.push('location_types');
  if (!sameSet(a.countries ?? [], b.countries ?? [])) out.push('countries');
  for (const f of ['regions', 'zips'] as const) {
    if (!sameSet((a[f] ?? []).map((x) => x.key), (b[f] ?? []).map((x) => x.key))) out.push(f);
  }
  const cityMap = (list: KeyedLocation[] = []) => {
    const m: Record<string, unknown[]> = {};
    for (const c of list) m[c.key] = [c.radius || 0, c.distance_unit];
    return m;
  };
  if (!sameRecord(cityMap(a.cities), cityMap(b.cities))) out.push('cities');
  const pinMap = (list: CustomLocation[] = []) => {
    const m: Record<string, unknown[]> = {};
    for (const c of list) m[legacyCellKey(c)] = [c.radius, c.distance_unit];
    return m;
  };
  if (!sameRecord(pinMap(a.custom_locations), pinMap(b.custom_locations))) out.push('custom_locations');
  return out;
}

/** Ghép từng ghim bên này với một ghim còn trống bên kia (cùng chỗ, cùng bán kính). Đếm cả ghim trùng. */
function samePins(a: CustomLocation[], b: CustomLocation[], o: Required<Omit<CompareOptions, 'legacy'>>): boolean {
  if (a.length !== b.length) return false;
  const used = new Array<boolean>(b.length).fill(false);
  for (const p of a) {
    const rp = toMeters(p.radius, p.distance_unit, o.defaultUnit);
    const j = b.findIndex(
      (q, k) =>
        !used[k] &&
        distanceMeters(p, q) <= o.pinToleranceMeters &&
        Math.abs(toMeters(q.radius, q.distance_unit, o.defaultUnit) - rp) <= o.radiusToleranceMeters,
    );
    if (j === -1) return false;
    used[j] = true;
  }
  return true;
}

/** Trả về tên các trường khác nhau; mảng rỗng nghĩa là hai cấu hình như nhau. */
export function diffLocationSpecs(a: LocationSpec, b: LocationSpec, opts: CompareOptions = {}): string[] {
  if (a === b) return [];
  if (opts.legacy) return legacyDiff(a, b);
  const o = {
    defaultUnit: opts.defaultUnit ?? 'mile',
    pinToleranceMeters: opts.pinToleranceMeters ?? 5,
    radiusToleranceMeters: opts.radiusToleranceMeters ?? 1,
    defaultLocationTypes: opts.defaultLocationTypes ?? ['home', 'recent'],
    defaultExpansionAllowed: opts.defaultExpansionAllowed ?? false,
  };
  const out: string[] = [];
  const exp = (s: LocationSpec) => s.location_expansion?.allowed ?? o.defaultExpansionAllowed;
  if (exp(a) !== exp(b)) out.push('location_expansion');
  const types = (s: LocationSpec) => (s.location_types?.length ? s.location_types : o.defaultLocationTypes);
  if (!sameSet(types(a), types(b))) out.push('location_types');
  if (!sameSet(a.countries ?? [], b.countries ?? [])) out.push('countries');
  for (const f of ['regions', 'zips'] as const) {
    if (!sameSet((a[f] ?? []).map((x) => x.key), (b[f] ?? []).map((x) => x.key))) out.push(f);
  }
  const cityMeters = (list: KeyedLocation[] = []) => {
    const m = new Map<string, number>();
    for (const c of list) m.set(c.key, toMeters(c.radius, c.distance_unit, o.defaultUnit));
    return m;
  };
  const ca = cityMeters(a.cities);
  const cb = cityMeters(b.cities);
  if (ca.size !== cb.size || [...ca].some(([k, r]) => !cb.has(k) || Math.abs(cb.get(k)! - r) > o.radiusToleranceMeters)) out.push('cities');
  if (!samePins(a.custom_locations ?? [], b.custom_locations ?? [], o)) out.push('custom_locations');
  return out;
}

export function areLocationSpecsEqual(a: LocationSpec, b: LocationSpec, opts: CompareOptions = {}): boolean {
  return diffLocationSpecs(a, b, opts).length === 0;
}
