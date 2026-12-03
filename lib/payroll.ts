// Compatibility value for historical snapshots, never a fee for a new entry.
export const LEGACY_FIELD_DAY_RATE_KURUS = 100_000;
export const MAX_MONEY_KURUS = 10_000_000_000;

/** Turkish input (35.000,50) and ungrouped decimal input (35000.50). */
export function parseMoneyKurus(value: string): number | null {
  const raw = value.trim();
  if (!raw) return null;
  let normalized: string;
  if (raw.includes(",")) {
    if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,2}$/.test(raw)) {
      throw new Error("Tutarı 35.000,50 veya 35000 şeklinde girin.");
    }
    normalized = raw.replaceAll(".", "").replace(",", ".");
  } else if (/^\d{1,3}(?:\.\d{3})+$/.test(raw)) {
    normalized = raw.replaceAll(".", "");
  } else {
    if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) throw new Error("Geçerli bir TL tutarı girin.");
    normalized = raw;
  }
  const [whole, decimal = ""] = normalized.split(".");
  const result = Number(whole) * 100 + Number(decimal.padEnd(2, "0"));
  if (!Number.isSafeInteger(result) || result < 0 || result > MAX_MONEY_KURUS) {
    throw new Error("Girilen tutar desteklenen aralığın dışında.");
  }
  return result;
}

export function parseHoursToMinutes(value: string): number {
  const raw = value.trim().replace(",", ".");
  if (!raw) return 0;
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) throw new Error("Saat bilgisini 2 veya 2,5 şeklinde girin.");
  const hours = Number(raw);
  if (!Number.isFinite(hours) || hours > 744) throw new Error("Mesai saati 0–744 arasında olmalı.");
  return Math.round(hours * 60);
}

export function calculateOvertime(minutes: number, fieldDays: number, internalRateKurus: number | null, fieldDayRateKurus: number | null) {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 744 * 60) throw new Error("Geçersiz mesai süresi.");
  if (!Number.isInteger(fieldDays) || fieldDays < 0 || fieldDays > 31) throw new Error("Saha günü 0–31 arasında tam sayı olmalı.");
  if (internalRateKurus !== null && (!Number.isSafeInteger(internalRateKurus) || internalRateKurus < 0 || internalRateKurus > MAX_MONEY_KURUS)) throw new Error("Geçersiz saat ücreti.");
  const internalKurus = minutes === 0 ? 0 : internalRateKurus === null ? null : Math.round(minutes * internalRateKurus / 60);
  if (fieldDayRateKurus !== null && (!Number.isSafeInteger(fieldDayRateKurus) || fieldDayRateKurus <= 0 || fieldDayRateKurus > MAX_MONEY_KURUS)) throw new Error("Geçerli bir günlük saha ücreti girin.");
  const fieldKurus = fieldDays === 0 ? 0 : fieldDayRateKurus === null ? null : fieldDays * fieldDayRateKurus;
  return { internalKurus, fieldKurus, totalKurus: internalKurus === null || fieldKurus === null ? null : internalKurus + fieldKurus };
}

export function currentMonth(): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit" }).formatToParts(new Date());
  return `${parts.find((p) => p.type === "year")!.value}-${parts.find((p) => p.type === "month")!.value}`;
}

export function todayIstanbul(): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  return `${parts.find((p) => p.type === "year")!.value}-${parts.find((p) => p.type === "month")!.value}-${parts.find((p) => p.type === "day")!.value}`;
}

export function money(value: number | null, fraction = false): string {
  if (value === null) return "Tanımlanmadı";
  return new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", minimumFractionDigits: fraction || value % 100 !== 0 ? 2 : 0, maximumFractionDigits: 2 }).format(value / 100);
}

export function inputMoney(value: number | null): string {
  return value === null ? "" : new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 }).format(value / 100);
}

/** Live Turkish thousands-dot formatting while typing: 1000 -> 1.000, 35000,5 -> 35.000,5 */
export function formatMoneyInput(raw: string): string {
  const cleaned = raw.replace(/[^\d,]/g, "");
  if (!cleaned) return "";
  const commaIdx = cleaned.indexOf(",");
  let whole = commaIdx === -1 ? cleaned : cleaned.slice(0, commaIdx);
  const decimal = commaIdx === -1 ? null : cleaned.slice(commaIdx + 1).replace(/,/g, "").slice(0, 2);
  whole = whole.replace(/^0+(?=\d)/, "");
  if (!whole && decimal !== null) whole = "0";
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return decimal !== null ? `${grouped},${decimal}` : grouped;
}

export function displayDate(value: string): string {
  return new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeZone: "Europe/Istanbul" }).format(new Date(value.length === 10 ? `${value}T12:00:00Z` : value));
}
