import { z } from "zod";
import { ApiError } from "./personnel-server";
import { monthSchema, periodVersionSchema, monthlyData, settlementSelect } from "./monthly-server";
import { MAX_MONEY_KURUS, todayIstanbul } from "./payroll";
import { isDate } from "./monthly-payroll";
import type { SettlementEntry } from "./monthly-types";

export const paymentFields = {
  amountKurus: z.number().int().positive("Tutar sıfırdan büyük olmalı.").max(MAX_MONEY_KURUS),
  paidDate: z.string().refine((value) => isDate(value) && value >= "2000-01-01" && value <= todayIstanbul(), "Gerçekleşen ödeme için geçerli, bugün veya önceki bir tarih girin."),
  method: z.enum(["bank", "cash", "other"]), reference: z.string().trim().max(120), note: z.string().trim().max(2000),
  allowSimilar: z.boolean(), allowOverpayment: z.boolean(),
};
export const newSettlementSchema = z.object({ id: z.string().uuid(), month: monthSchema, periodVersion: periodVersionSchema, rowId: z.string().min(1).max(100), kind: z.enum(["advance", "payment"]), ...paymentFields }).strict();
export const changeSettlementSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("update"), month: monthSchema, periodVersion: periodVersionSchema, entryVersion: z.number().int().positive(), ...paymentFields, reason: z.string().trim().min(3, "Düzeltme nedenini en az 3 karakterle belirtin.").max(500) }).strict(),
  z.object({ action: z.literal("void"), month: monthSchema, periodVersion: periodVersionSchema, entryVersion: z.number().int().positive(), reason: z.string().trim().min(3, "İptal nedenini en az 3 karakterle belirtin.").max(500) }).strict(),
]);

export async function getSettlement(db: D1Database, id: string) {
  return db.prepare(`${settlementSelect} WHERE s.id = ?`).bind(id).first<SettlementEntry>();
}

export function sameSettlement(entry: SettlementEntry, input: z.infer<typeof newSettlementSchema>) {
  return entry.month === input.month && entry.rowId === input.rowId && entry.kind === input.kind && entry.amountKurus === input.amountKurus && entry.paidDate === input.paidDate && entry.method === input.method && entry.reference === input.reference && entry.note === input.note;
}

export async function checkSettlement(db: D1Database, input: { month: string; periodVersion: number; rowId: string; kind: "advance" | "payment"; amountKurus: number; paidDate: string; allowSimilar: boolean; allowOverpayment: boolean }, previous?: SettlementEntry) {
  const data = await monthlyData(db, input.month);
  if (!data.period || data.period.version !== input.periodVersion) throw new ApiError(409, "Bu ayın kayıtları değişti. Pencereyi kapatıp listeyi yenileyin.");
  const row = data.rows.find((row) => row.id === input.rowId);
  if (!row || !row.included) throw new ApiError(400, "Önce personeli seçili ayın maaş listesine dahil edin.");
  const similar = data.transactions.find((entry) => !entry.voidedAt && entry.id !== previous?.id && entry.rowId === input.rowId && entry.kind === input.kind && entry.amountKurus === input.amountKurus && entry.paidDate === input.paidDate);
  if (similar && !input.allowSimilar) throw new ApiError(409, "Aynı personel, tarih, tür ve tutarda başka kayıt var. Ayrı bir gerçek işlemse benzer kayıt onayını işaretleyin.");
  const nextPaid = row.totalPaidKurus - (previous?.amountKurus ?? 0) + input.amountKurus;
  if (row.totalKurus !== null && nextPaid > row.totalKurus && (!previous || input.amountKurus > previous.amountKurus) && !input.allowOverpayment) throw new ApiError(409, "Bu kayıt toplam hak edişi aşıyor. Gerçekleşen tutar doğruysa fazla ödeme onayını işaretleyin.");
  return data;
}
