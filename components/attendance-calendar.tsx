"use client";
import { attendanceCalendar } from '@/lib/attendance-calendar';
import { leaveLabels, LEAVE_KINDS } from '@/lib/leave-records';
import { todayIstanbul, displayDate } from '@/lib/payroll';
import type { MonthlyData } from '@/lib/monthly-types';

export default function AttendanceCalendar({data,employeeId,selected,onSelect}:{data:MonthlyData;employeeId:string;selected:string;onSelect:(date:string)=>void}) {
  const {leading,dates}=attendanceCalendar(data,employeeId);
  return <div className="attendance-calendar">
    <div className="attendance-legend"><span className="leave-paid_leave">Ücretli izin</span><span className="leave-unpaid_leave">Ücretsiz izin</span><span className="leave-absence">Devamsızlık</span><span className="leave-work">Mesai / saha</span></div>
    <div className="attendance-grid">
      {['Pzt','Sal','Çar','Per','Cum','Cmt','Paz'].map(day=><span className="attendance-weekday" key={day}>{day}</span>)}
      {Array.from({length:leading},(_,i)=><div className="attendance-blank" key={`empty${i}`}/>)}
      {dates.map(day=><button type="button" key={day.date} aria-label={`${displayDate(day.date)}, ${day.leaves.length} izin veya devamsızlık, ${day.overtime.length} mesai kaydı`} aria-pressed={selected===day.date} className={`attendance-day ${day.date===todayIstanbul()?'today':''} ${day.date>todayIstanbul()?'future':''}`} onClick={()=>onSelect(day.date)}>
        <strong>{Number(day.date.slice(-2))}</strong><div>{LEAVE_KINDS.map(kind=>{const n=day.leaves.filter(e=>e.kind===kind).length;return n?<span className={`attendance-mark leave-${kind}`} key={kind}><i/>{leaveLabels[kind]} <b>{n}</b></span>:null;})}{day.overtime.some(e=>e.kind==='internal')&&<span className="attendance-mark leave-work"><i/>Şirket içi <b>{day.overtime.filter(e=>e.kind==='internal').length}</b></span>}{day.overtime.some(e=>e.kind==='field')&&<span className="attendance-mark leave-field"><i/>Saha <b>{day.overtime.filter(e=>e.kind==='field').length}</b></span>}</div>
      </button>)}
    </div>
    <p className="attendance-caption">İşaretler o tarihteki kayıt sayısını gösterir. Kayıt olmayan günler için çalışma veya devamsızlık varsayılmaz. Ayrıntı için bir güne dokunun.</p>
  </div>;
}
