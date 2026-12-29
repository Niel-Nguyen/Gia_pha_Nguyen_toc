import { formatGenealogyDate, type Gender, type LivingStatus, type Person } from '@giapha/domain';

export function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .slice(-2)
    .join('')
    .toUpperCase();
}

export function formatLifeSpan(person: Person): string {
  if (person.isRedacted) return 'Riêng tư';
  const birth = formatGenealogyDate(person.birthDate, person.birthYear);
  const death = formatGenealogyDate(person.deathDate, person.deathYear);
  if (birth && death) return `${birth} – ${death}`;
  if (birth) return person.livingStatus === 'living' ? `Sinh ${birth}` : `${birth} – ?`;
  if (death) return `? – ${death}`;
  return person.livingStatus === 'living' ? 'Còn sống' : 'Chưa rõ năm';
}

export function formatGender(gender: Gender): string {
  switch (gender) {
    case 'male':
      return 'Nam';
    case 'female':
      return 'Nữ';
    case 'other':
      return 'Khác';
    default:
      return 'Chưa rõ';
  }
}

export function formatLivingStatus(status: LivingStatus): string {
  switch (status) {
    case 'living':
      return 'Còn sống';
    case 'deceased':
      return 'Đã mất';
    default:
      return 'Chưa rõ';
  }
}

export function isGoogleMapsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      (hostname === 'google.com' ||
        hostname.endsWith('.google.com') ||
        hostname === 'goo.gl' ||
        hostname === 'maps.app.goo.gl')
    );
  } catch {
    return false;
  }
}

export function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function generateClientId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}
