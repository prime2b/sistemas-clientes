'use client';
import {useState} from 'react';
import {CalendarClock,Check,Loader2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {toast} from 'sonner';
import {holidayDate,holidayLocal,holidayTimestamp,holidayNoticeText,type HolidayState} from '../lib/holiday';
export default function HolidayPanel({holiday,onSave}:{holiday:HolidayState;onSave:(input:{enabled:boolean;startsAt:number;endsAt:number;message:string})=>Promise<void>}){
 const [start,setStart]=useState(()=>holidayLocal(holiday.state==='expired'||holiday.state==='disabled'?Date.now():holiday.startsAt)),[end,setEnd]=useState(()=>holidayLocal(holiday.state==='expired'||holiday.state==='disabled'?Date.now()+86400000:holiday.endsAt)),[message,setMessage]=useState(holiday.message),[saving,setSaving]=useState(false);
 const startAt=holidayTimestamp(start),endAt=holidayTimestamp(end),valid=Number.isFinite(startAt)&&Number.isFinite(endAt)&&endAt>Math.max(startAt,Date.now())&&endAt-startAt<=90*86400000&&!!message.trim();
 const save=async(enabled:boolean)=>{setSaving(true);try{await onSave({enabled,startsAt:enabled?startAt:holiday.startsAt,endsAt:enabled?endAt:holiday.endsAt,message});toast.success(enabled?'Modo Feriado salvo. O retorno será automático.':'Modo Feriado encerrado.');}catch(error){toast.error(error instanceof Error?error.message:'Não foi possível salvar.');}finally{setSaving(false);}};
 const active=holiday.state==='active',scheduled=holiday.state==='scheduled';
 return <section className="cc-settings-card cc-holiday-settings" aria-label="Modo Feriado"><div className="cc-card-heading"><CalendarClock size={21}/><div><h2>Modo Feriado</h2><p>Programe feriados, recessos e fechamentos excepcionais.</p></div><span className={'tag '+(active?'amber':scheduled?'blue':'grey')}>{active?'Ativo':scheduled?'Programado':holiday.state==='expired'?'Encerrado automaticamente':'Desativado'}</span></div>
  {(active||scheduled)&&<p className="cc-holiday-current">{active?'Avisando clientes que entrarem em contato.':'Início em '+holidayDate(holiday.startsAt)+'.'} Retorno normal em <strong>{holidayDate(holiday.endsAt)}</strong>, horário de Brasília.</p>}
  <div className="cc-holiday-date-grid"><label className="field"><span>Início (Brasília)</span><Input type="datetime-local" value={start} onChange={e=>setStart(e.target.value)} disabled={saving}/></label><label className="field"><span>Retorno automático (Brasília)</span><Input type="datetime-local" value={end} onChange={e=>setEnd(e.target.value)} disabled={saving}/></label></div>
  <label className="field"><span>Mensagem de fechamento</span><Textarea rows={5} maxLength={800} value={message} onChange={e=>setMessage(e.target.value)} disabled={saving}/><small>Um aviso por contato no período. Sem consultas ao catálogo ou à IA. Use datas explícitas em fechamentos de vários dias.</small></label>
  {active&&holidayNoticeText(holiday)!==holiday.message&&<p className="cc-holiday-current">Aviso após meia-noite: {holidayNoticeText(holiday)}</p>}
  <div className="cc-holiday-actions"><Button onClick={()=>void save(true)} disabled={saving||!valid}>{saving?<Loader2 className="spin" size={16}/>:<Check size={16}/>} {active||scheduled?'Salvar período':'Programar fechamento'}</Button>{(active||scheduled)&&<Button variant="outline" disabled={saving} onClick={()=>void save(false)}>Encerrar agora</Button>}</div>
 </section>;
}
