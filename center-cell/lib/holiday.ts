export const HOLIDAY_TIMEZONE='America/Sao_Paulo';
export type HolidayWindow={id:string;enabled:boolean;startsAt:number;endsAt:number;message:string};
export type HolidayState=HolidayWindow&{state:'active'|'scheduled'|'expired'|'disabled'};
// The owner approved this one exceptional closure. It expires by timestamp,
// and an explicit saved configuration (including cancellation) takes priority.
export const INITIAL_HOLIDAY:HolidayWindow={id:'center-cell-2026-12-08',enabled:true,startsAt:Date.parse('2026-12-08T00:00:00-03:00'),endsAt:Date.parse('2026-12-09T08:00:00-03:00'),message:'Olá! Tudo bem? Hoje a Center Cell está fechada devido ao feriado.\n\nRetomaremos nossos atendimentos amanhã, às 8h.\n\nAgradecemos a compreensão!'};
export function holidayState(window:HolidayWindow,now=Date.now()):HolidayState{
 return {...window,state:!window.enabled?'disabled':now<window.startsAt?'scheduled':now>=window.endsAt?'expired':'active'};
}
export function holidayDate(at:number){return new Intl.DateTimeFormat('pt-BR',{timeZone:HOLIDAY_TIMEZONE,day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(at);}
const localFormatter=new Intl.DateTimeFormat('sv-SE',{timeZone:HOLIDAY_TIMEZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function holidayLocal(at:number){return localFormatter.format(at).replace(' ','T');}
/** Resolve a local civil time in São Paulo, independent of the browser timezone. */
export function holidayTimestamp(value:string){
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return NaN;
 const intended=Date.parse(value+'Z');if(!Number.isFinite(intended))return NaN;
 let candidate=intended;
 for(let i=0;i<3;i++){const shown=Date.parse(holidayLocal(candidate)+'Z');candidate+=intended-shown;}
 return holidayLocal(candidate)===value?candidate:NaN;
}

/** The approved notice remains truthful during the overnight hours before reopening. */
export function holidayNoticeText(window:HolidayWindow,now=Date.now()){if(window.id===INITIAL_HOLIDAY.id&&window.message===INITIAL_HOLIDAY.message&&holidayLocal(now).slice(0,10)==='2026-12-09')return 'Olá! Tudo bem? A Center Cell ainda está fechada devido ao feriado de ontem.\n\nRetomaremos nossos atendimentos hoje, às 8h.\n\nAgradecemos a compreensão!';return window.message;}
