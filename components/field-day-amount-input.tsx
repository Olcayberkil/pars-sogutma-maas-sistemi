"use client";
import { formatMoneyInput } from "@/lib/payroll";

export default function FieldDayAmountInput({ value, onChange, label = "Bu günün saha mesaisi ücreti", description = "Seçilen personelin yalnızca bu tarihteki saha kaydı için geçerlidir.", required = true }: { value: string; onChange: (value: string) => void; label?: string; description?: string; required?: boolean }) {
  return <label className="form-field full field-day-amount"><span>{label}{required && <span aria-hidden="true"> *</span>}</span><div className="money-input"><input aria-label={label} inputMode="decimal" required={required} value={value} onChange={event => onChange(formatMoneyInput(event.target.value))} placeholder="Örn. 1.500,50"/><span>TL / gün</span></div><small>{description}</small></label>;
}
