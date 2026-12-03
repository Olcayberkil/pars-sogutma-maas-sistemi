import { money } from "@/lib/payroll";
import type { PayrollRow } from "@/lib/monthly-types";

export function BalanceAmount({ balance }: { balance: number | null }) {
  return balance === null ? <span className="monthly-missing">Hesaplanamıyor</span> : balance < 0 ? <strong className="overpaid-text">{money(-balance)} fazla</strong> : <strong>{money(balance)}</strong>;
}

export function PaymentStatus({ status }: { status: PayrollRow["paymentStatus"] }) {
  const labels = { unknown: "Ücret eksik", unpaid: "Ödenmedi", partial: "Kısmi ödendi", paid: "Tamamlandı", overpaid: "Fazla ödeme", none: "Ödeme gerekmiyor" };
  return <span className={`payment-status payment-${status}`}><span />{labels[status]}</span>;
}
