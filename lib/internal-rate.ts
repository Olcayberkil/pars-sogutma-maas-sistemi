export const MONTHLY_BASE_HOURS = 225;
export const MULTIPLIER_SCALE = 10_000;
export type InternalRateMode = 'fixed' | 'multiplier';
export type RateConfig = { internalRateMode?: InternalRateMode; internalMultiplierBps?: number | null; monthlyHours?: number };
export type WageConfig = RateConfig & { monthlyNetKurus: number | null; internalRateKurus: number | null };

export function normalizedRate(config: RateConfig): { internalRateMode: InternalRateMode; internalMultiplierBps: number | null; monthlyHours: number } {
  const internalRateMode = config.internalRateMode === 'multiplier' ? 'multiplier' : 'fixed';
  return { internalRateMode, internalMultiplierBps: internalRateMode === 'multiplier' ? config.internalMultiplierBps ?? null : null, monthlyHours: config.monthlyHours ?? MONTHLY_BASE_HOURS };
}
const roundedRatio = (numerator: bigint, denominator: bigint) => Number((numerator + denominator / BigInt(2)) / denominator);
export function baseHourlyKurus(config: WageConfig) {
  return config.monthlyNetKurus === null ? null : roundedRatio(BigInt(config.monthlyNetKurus), BigInt(config.monthlyHours ?? MONTHLY_BASE_HOURS));
}
export function effectiveInternalRate(config: WageConfig): number | null {
  const rate = normalizedRate(config);
  if (rate.internalRateMode === 'fixed') return config.internalRateKurus;
  if (config.monthlyNetKurus === null || rate.internalMultiplierBps === null) return null;
  return roundedRatio(BigInt(config.monthlyNetKurus) * BigInt(rate.internalMultiplierBps), BigInt(rate.monthlyHours) * BigInt(MULTIPLIER_SCALE));
}
export function internalOvertimeKurus(config: WageConfig, minutes: number): number | null {
  if (!minutes) return 0;
  const rate = normalizedRate(config);
  if (rate.internalRateMode === 'fixed') return config.internalRateKurus === null ? null : Math.round(config.internalRateKurus * minutes / 60);
  if (config.monthlyNetKurus === null || rate.internalMultiplierBps === null) return null;
  // Round the final entry once. Displayed hourly rates do not become a second
  // source of rounding, and large amounts retain integer precision.
  return roundedRatio(BigInt(config.monthlyNetKurus) * BigInt(rate.internalMultiplierBps) * BigInt(minutes), BigInt(rate.monthlyHours) * BigInt(MULTIPLIER_SCALE) * BigInt(60));
}
export function parseMultiplier(value: string): number | null {
  const raw = value.trim(); if (!raw) return null;
  if (!/^\d{1,3}(?:[.,]\d{1,4})?$/.test(raw)) throw new Error('Katsayıyı 1,5 veya 2 şeklinde girin; en fazla 4 ondalık basamak kullanın.');
  const [whole, fraction = ''] = raw.replace(',', '.').split('.');
  const bps = Number(whole) * MULTIPLIER_SCALE + Number(fraction.padEnd(4,'0'));
  if (bps < 1 || bps > 100 * MULTIPLIER_SCALE) throw new Error('Katsayı sıfırdan büyük ve en fazla 100 olmalı.');
  return bps;
}
export function multiplierInput(bps: number | null | undefined) { return bps == null ? '' : new Intl.NumberFormat('tr-TR',{maximumFractionDigits:4}).format(bps / MULTIPLIER_SCALE); }
export function rateDescription(config: RateConfig) { const rate=normalizedRate(config); return rate.internalRateMode === 'fixed' ? 'Sabit saat ücreti' : `${rate.internalMultiplierBps === null ? 'Katsayı bekleniyor' : `×${multiplierInput(rate.internalMultiplierBps)}`}`; }
