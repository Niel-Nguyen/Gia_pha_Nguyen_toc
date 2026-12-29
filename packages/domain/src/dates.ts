export interface ParsedGenealogyDate {
  value: string;
  year: number;
}

function isValidYear(year: number): boolean {
  return year >= 1000 && year <= new Date().getFullYear() + 1;
}

function buildDate(year: number, month?: number, day?: number): ParsedGenealogyDate | null {
  if (!isValidYear(year)) return null;
  if (month === undefined) return { value: String(year), year };
  if (month < 1 || month > 12) return null;
  if (day === undefined) {
    return { value: `${year}-${String(month).padStart(2, '0')}`, year };
  }

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > daysInMonth) return null;
  return {
    value: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    year,
  };
}

export function parseGenealogyDate(input: string): ParsedGenealogyDate | null {
  const value = input.trim();
  if (!value) return null;

  const slashParts = value.split('/');
  if (slashParts.length === 3) {
    const [dayText, monthText, yearText] = slashParts;
    if (!dayText || !monthText || !yearText || !/^\d{4}$/.test(yearText)) return null;
    const day = Number(dayText);
    const month = Number(monthText);
    const year = Number(yearText);
    if (!/^\d{1,2}$/.test(dayText) || !/^\d{1,2}$/.test(monthText)) return null;
    return buildDate(year, month, day);
  }

  if (slashParts.length === 2) {
    const [monthText, yearText] = slashParts;
    if (
      !monthText ||
      !yearText ||
      !/^\d{1,2}$/.test(monthText) ||
      !/^\d{4}$/.test(yearText)
    ) {
      return null;
    }
    return buildDate(Number(yearText), Number(monthText));
  }

  const isoMatch = value.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/);
  if (!isoMatch) return null;
  const [, yearText, monthText, dayText] = isoMatch;
  return buildDate(
    Number(yearText),
    monthText ? Number(monthText) : undefined,
    dayText ? Number(dayText) : undefined,
  );
}

export function formatGenealogyDate(value?: string, fallbackYear?: number): string {
  const parsed = value ? parseGenealogyDate(value) : null;
  if (!parsed) return fallbackYear ? String(fallbackYear) : '';

  const isoParts = parsed.value.split('-');
  if (isoParts.length === 3) return `${isoParts[2]}/${isoParts[1]}/${isoParts[0]}`;
  if (isoParts.length === 2) return `${isoParts[1]}/${isoParts[0]}`;
  return isoParts[0] ?? '';
}
