"use client";
import { Calculator } from 'lucide-react';
import { money, formatMoneyInput, parseMoneyKurus } from '@/lib/payroll';
import { baseHourlyKurus, effectiveInternalRate, parseMultiplier, MONTHLY_BASE_HOURS, type InternalRateMode } from '@/lib/internal-rate';

export type RateFieldsValue = { internalRateMode: InternalRateMode; internalMultiplier: string; internalRate: string };
export default function OvertimeRateFields({value,monthlyNet,allowFixed,onChange}:{value:RateFieldsValue;monthlyNet:string;allowFixed:boolean;onChange:(fields:Partial<RateFieldsValue>)=>void}) {
  let base:number|null=null,rate:number|null=null,invalid='';
  try {
    const salary=parseMoneyKurus(monthlyNet);
    if(value.internalRateMode==='multiplier') { const config={monthlyNetKurus:salary,internalRateKurus:null,internalRateMode:'multiplier' as const,internalMultiplierBps:parseMultiplier(value.internalMultiplier),monthlyHours:MONTHLY_BASE_HOURS};base=baseHourlyKurus(config);rate=effectiveInternalRate(config); }
    else rate=parseMoneyKurus(value.internalRate);
  } catch(error) {invalid=error instanceof Error?error.message:'Ücret bilgilerini kontrol edin.';}
  return <div className="overtime-rate-config full"><div className="rate-config-heading"><Calculator size={17}/><strong>Şirket içi mesai hesabı</strong></div>
    {allowFixed?<label className="form-field">Hesaplama yöntemi<select value={value.internalRateMode} onChange={e=>onChange({internalRateMode:e.target.value as InternalRateMode})}><option value="multiplier">Saatlik maaş × katsayı</option><option value="fixed">Mevcut sabit saat ücreti</option></select><small>Katsayıya geçmek için hesaplama yöntemini değiştirin.</small></label>:<p className="rate-config-rule">Saatlik maaş × personelin mesai katsayısı</p>}
    {value.internalRateMode==='multiplier'?<><div className="rate-config-inputs"><label className="form-field">Mesai katsayısı<div className="money-input"><input aria-label="Mesai katsayısı" inputMode="decimal" autoComplete="off" maxLength={12} placeholder="Örn. 1,5 veya 2" value={value.internalMultiplier} onChange={e=>onChange({internalMultiplier:e.target.value})}/><span>kat</span></div><small>Henüz belirlenmediyse boş bırakabilirsiniz.</small></label></div><div className="rate-config-preview" aria-live="polite"><div><span>Personelin saatlik maaşı</span><strong>{base===null?'Maaş bekleniyor':money(base)}</strong></div><div><span>Mesai saat ücreti</span><strong>{rate===null?'Bilgiler eksik':money(rate)}</strong></div></div><p className="rate-config-explainer">Katsayı girildiğinde mesai saat ücreti otomatik hesaplanır. Devamsızlık kesintisinden önceki net maaş kullanılır. Mesai tutarı son aşamada kuruşa yuvarlanır.</p></>:<label className="form-field">Sabit mesai saat ücreti<div className="money-input"><input aria-label="Sabit mesai saat ücreti" inputMode="decimal" value={value.internalRate} onChange={e=>onChange({internalRate:formatMoneyInput(e.target.value)})}/><span>TL / saat</span></div></label>}
    {invalid&&<p className="rate-config-error" role="status">{invalid}</p>}
  </div>;
}
