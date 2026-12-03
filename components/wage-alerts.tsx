"use client";
import {useEffect,useState} from 'react';
import {CircleAlert,ArrowUpRight,RefreshCw} from 'lucide-react';
import {api} from '@/lib/client-api';
import {money} from '@/lib/payroll';
import {labelMonth} from '@/lib/monthly-payroll';
import {rateDescription} from '@/lib/internal-rate';
import type {WageDifference} from '@/lib/wage-alerts';

export function WageAlertsList({alerts,onOpen,disabled=false}:{alerts:WageDifference[];onOpen:(alert:WageDifference)=>void;disabled?:boolean}){
 const [expanded,setExpanded]=useState(false);
 if(!alerts.length)return null;
 const shown=expanded?alerts:alerts.slice(0,6);
 return <section className="wage-alert-panel" aria-label="Personel kartından farklı aylık ücretler"><div className="wage-alert-heading"><CircleAlert size={19}/><div><h2>{alerts.length} aylık ücret tanımı personel kartından farklı</h2><p>Aylık ücretler ayrı saklanır. Bu aya özel ücretleri koruyabilir veya ilgili ayda karttan doldurabilirsiniz.</p></div></div>
  <div className="wage-alert-list">{shown.map(alert=><div className="wage-alert-row" key={alert.rowId}><div><strong>{alert.employeeName}</strong><small>{labelMonth(alert.month)} · {alert.changes.join(' · ')}</small></div><button type="button" className="text-btn" disabled={disabled} onClick={()=>onOpen(alert)}>Karşılaştır <ArrowUpRight size={14}/></button></div>)}</div>
  {alerts.length>6&&<button type="button" className="text-btn wage-alert-expand" onClick={()=>setExpanded(!expanded)}>{expanded?'Listeyi daralt':`${alerts.length} kaydın tamamını göster`}</button>}
 </section>;
}

export function WageComparison({difference,onFill,disabled=false}:{difference:WageDifference;onFill?:()=>void;disabled?:boolean}){
 const price=(value:number|null)=>value===null?'Bilinmiyor':money(value);
 return <section className="wage-comparison" aria-label="Aylık ücret ve personel kartı karşılaştırması"><h3><CircleAlert size={16}/> Ücret tanımları farklı</h3><p>{difference.changes.join(' · ')}. Bu aya özel bir ücret belirlediyseniz mevcut tanımı kullanabilirsiniz.</p><div className="wage-comparison-grid">{([{title:'Bu aydaki kayıt',wage:difference.snapshot},{title:'Personel kartı',wage:difference.card}]as const).map(({title,wage})=><div key={title}><strong>{title}</strong><dl><div><dt>Net maaş</dt><dd>{price(wage.monthlyNetKurus)}</dd></div><div><dt>Mesai tanımı</dt><dd>{rateDescription(wage)}</dd></div><div><dt>Mesai saat ücreti</dt><dd>{price(wage.internalRateKurus)}</dd></div></dl></div>)}</div><small>Kart tanımının geçerliliği: {labelMonth(difference.effectiveMonth)}. Karttaki ücretleri forma aldıktan sonra Kaydet ile bu aya uygulayabilirsiniz.</small>{onFill&&<button type="button" className="btn secondary compact-btn" disabled={disabled} onClick={onFill}><RefreshCw size={14}/> Karttaki ücretleri forma al</button>}</section>;
}

export default function WageAlertsPanel({revision,onOpen}:{revision:number;onOpen:(alert:WageDifference)=>void}){
 const [alerts,setAlerts]=useState<WageDifference[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true),[refresh,setRefresh]=useState(0);
 useEffect(()=>{let ignore=false;setLoading(true);setError('');api<{alerts:WageDifference[]}>('/api/payroll/wage-alerts').then(value=>{if(!ignore)setAlerts(value.alerts);}).catch(caught=>{if(!ignore)setError(caught instanceof Error?caught.message:'Ücret karşılaştırmaları alınamadı.');}).finally(()=>{if(!ignore)setLoading(false);});return()=>{ignore=true;};},[revision,refresh]);
 if(error)return <div className="error-banner" role="alert"><span>{error}</span><button className="text-btn" disabled={loading} onClick={()=>setRefresh(n=>n+1)}>Ücret uyarılarını yenile</button></div>;
 return <WageAlertsList alerts={alerts} onOpen={onOpen} disabled={loading}/>;
}
