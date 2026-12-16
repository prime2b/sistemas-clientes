'use client';
import {inboxQueue} from '../lib/inbox-queues';
import ContactAvatar from './contact-avatar';
import {WhatsAppIcon} from './whatsapp-icon';
import {useEffect,useState} from 'react';
import {ArrowRight,Check,Clock3,FlaskConical,MessageSquare} from 'lucide-react';

type Row=Record<string,any>;
type Props={data:Row;cfg:Row;conversations:Row[];busy:string;onOpen:(conversation:Row,focus:boolean)=>void;onAutoAssign:(id:string)=>void;onAssign:(id:string,name:string)=>void;onFilter:(filter:string)=>void;onNavigate:(page:string)=>void;onTest:()=>void;onShowList:()=>void};
const ageMinutes=(timestamp:number)=>Math.max(0,Math.floor((Date.now()-timestamp)/60000));
const elapsed=(minutes:number)=>minutes<1?'agora':minutes<60?`${minutes} min`:`${Math.floor(minutes/60)} h${minutes%60?` ${minutes%60} min`:''}`;
const initials=(name:string)=>(name||'?').trim().split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase();
const sameDay=(left:number,right:number)=>{const a=new Date(left),b=new Date(right);return a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()&&a.getDate()===b.getDate();};

export default function InboxOverview({data,cfg,conversations,busy,onOpen,onAutoAssign,onAssign,onFilter,onNavigate,onTest,onShowList}:Props){
  const [greeting,setGreeting]=useState('Olá');
  useEffect(()=>{const hour=new Date().getHours();setGreeting(hour<12?'Bom dia':hour<18?'Boa tarde':'Boa noite');},[]);
  const active=conversations.filter(c=>!c.archived_at&&c.status!=='closed');
  const queueById=new Map(active.map(c=>[c.id,inboxQueue(c)]));
  const since=(c:Row)=>Number(c.sessionQueueAt||c.last_inbound||c.updated);
  const waiting=active.filter(c=>queueById.get(c.id)==='waiting').sort((a,b)=>since(a)-since(b));
  const next=waiting[0],oldest=next?ageMinutes(since(next)):0;
  const overdue=waiting.filter(c=>ageMinutes(since(c))>=30).length;
  const unanswered=active.filter(c=>queueById.get(c.id)==='unanswered').length;
  const serving=active.filter(c=>queueById.get(c.id)==='serving').length;
  const closedToday=conversations.filter(c=>!c.archived_at&&c.status==='closed'&&sameDay(Number(c.updated),Date.now())).length;
  const whatsapp=data.activation?.steps?.find((step:Row)=>step.id==='whatsapp');
  const internal=data.activation?.steps?.find((step:Row)=>step.id==='internal');
  const otherSteps=(data.activation?.steps||[]).filter((step:Row)=>!['whatsapp','internal'].includes(step.id));
  const othersReady=otherSteps.every((step:Row)=>step.done);
  const metrics=[
    {label:'Atendendo',value:serving,detail:'Com a Ceci ou a equipe',tone:'green',filter:'serving'},
    {label:'Não atendidas',value:unanswered,detail:'Sem primeira resposta',tone:unanswered?'red':'muted',filter:'unanswered'},
    {label:'Aguardando atendimento',value:waiting.length,detail:overdue?`${overdue} há mais de 30 min`:'Na fila da equipe',tone:overdue?'red':'muted',filter:'waiting'},
    {label:'Finalizadas hoje',value:closedToday,detail:closedToday?'Concluídas pela equipe':'Nenhuma ainda',tone:'muted',filter:'closedToday'}
  ];
  const roleLabel=next?.lastMessageRole==='assistant'?'Ceci':next?.lastMessageRole==='agent'?'equipe':next?.lastMessageRole==='user'?'cliente':'sistema';
  return <main className="cx-chat cx-overview-pane"><div className="cx-overview-scroll"><div className="cx-overview-content">
    <header className="cx-overview-heading"><div><h2>{greeting}. {waiting.length?`${waiting.length} ${waiting.length===1?'cliente espera':'clientes esperam'} por você.`:'Sua fila está em dia.'}</h2><p>{next?<>A conversa mais antiga está sem resposta há <strong>{elapsed(oldest)}</strong>. Priorize este atendimento.</>:'Acompanhe os atendimentos e prepare a Ceci para receber novas mensagens.'}</p></div><button className="cx-overview-mobile-link" onClick={onShowList}>Ver conversas <ArrowRight size={15}/></button></header>
    {next?<section className="cx-next-card" aria-label="Próxima conversa a responder"><div className="cx-next-label"><strong>PRÓXIMA DA FILA</strong>{oldest>=30&&<span><Clock3 size={12}/> {elapsed(oldest)} sem resposta</span>}</div><div className="cx-next-person"><span className="cx-next-avatar-wrap"><ContactAvatar conversation={next} className="cx-next-avatar"/><i/></span><div className="cx-next-detail"><div className="cx-next-title"><strong>{next.name||next.phone||'Cliente'}</strong><span>{next.assigned?`Atribuída a ${next.assigned}`:'Sem responsável'}</span></div><div className="cx-next-message"><small>Última mensagem · {roleLabel} · {next.lastMessageAt?new Date(next.lastMessageAt).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'agora'}</small><p>{next.preview||'Abra a conversa para acompanhar o histórico.'}</p></div></div></div><div className="cx-next-actions"><button className="cx-overview-primary" onClick={()=>onOpen(next,true)}>Responder agora <ArrowRight size={15}/></button><button className="cx-overview-secondary" disabled={!!busy} onClick={()=>onAutoAssign(next.id)}>{next.assigned?'Reatribuir automaticamente':'Distribuir para a equipe'}</button><label className="cx-overview-transfer"><span className="sr-only">Transferir conversa para uma atendente</span><select aria-label="Transferir conversa para uma atendente" value="" disabled={!!busy} onChange={event=>onAssign(next.id,event.target.value)}><option value="" disabled>Transferir…</option>{(cfg.team||[]).filter((name:string)=>name!==next.assigned).map((name:string)=><option key={name} value={name}>{name}</option>)}</select></label></div></section>:<section className="cx-next-card cx-next-empty"><span className="cx-next-icon"><Check size={19}/></span><div><strong>Nenhum cliente aguardando resposta</strong><p>Novas conversas atribuídas à equipe aparecerão aqui.</p></div><button className="cx-overview-secondary" onClick={onShowList}>Ver todas as conversas</button></section>}
    <div className="cx-overview-metrics">{metrics.map(metric=><button className="cx-overview-metric" key={metric.label} onClick={()=>{onFilter(metric.filter);onShowList()}} aria-label={`${metric.label}: ${metric.value}. Mostrar conversas`}><span>{metric.label}</span><strong>{metric.value}</strong><small className={metric.tone}>{metric.detail}</small></button>)}</div>
    <div className="cx-overview-bottom"><section className="cx-overview-card"><header><strong>Preparação para atender em produção</strong><span>{data.activation?.completed||0} de {data.activation?.total||0}</span></header><div className="cx-overview-progress" role="progressbar" aria-label="Preparo do atendimento" aria-valuenow={data.activation?.completed||0} aria-valuemin={0} aria-valuemax={data.activation?.total||0}><span style={{width:`${data.activation?.total?100*data.activation.completed/data.activation.total:0}%`}}/></div><div className="cx-overview-step"><span className={'cx-overview-step-icon '+(whatsapp?.done?'ready':'')}><WhatsAppIcon width={17} height={17}/></span><div><strong>{whatsapp?.done?'WhatsApp conectado':'Conectar o WhatsApp'}</strong><small>{whatsapp?.detail||'Pareie o número pelo QR Code.'}</small></div><button onClick={()=>onNavigate('integrations')}>{whatsapp?.done?'Ver conexão':'Conectar'}</button></div><div className="cx-overview-step"><span className={'cx-overview-step-icon '+(internal?.done?'ready':'')}><FlaskConical size={17}/></span><div><strong>Testar a Ceci</strong><small>{internal?.done?'Resposta em teste interno validada.':'Confira a resposta antes do atendimento real.'}</small></div><button onClick={onTest}>Testar</button></div><div className="cx-overview-step"><span className={'cx-overview-step-icon '+(othersReady?'ready':'')}><Check size={17}/></span><div><strong>{othersReady?'Demais etapas validadas':'Concluir preparo da operação'}</strong><small>{othersReady?'MercadoPhone, catálogo, IA e recebimento prontos.':`${otherSteps.filter((step:Row)=>step.done).length} de ${otherSteps.length} etapas concluídas.`}</small></div>{!othersReady&&<button onClick={()=>onNavigate(otherSteps.find((step:Row)=>!step.done)?.page||'integrations')}>Ver etapas</button>}</div></section>
    <section className="cx-overview-card cx-overview-team"><header><strong>Equipe agora</strong><button onClick={()=>onNavigate('settings-team')}>Gerenciar <ArrowRight size={13}/></button></header>{(cfg.team||[]).map((name:string,index:number)=>{const load=active.filter(c=>c.status==='human'&&c.assigned===name);const pending=load.filter(c=>Number(c.last_inbound)>Number(c.lastAgentAt||0)).length;return <div className="cx-overview-member" key={name}><span className={'cx-overview-member-avatar shade-'+index}>{initials(name)}</span><strong>{name}</strong><small>{pending?`${pending} aguardando resposta`:load.length?`${load.length} em aberto`:'Sem atendimentos em aberto'}</small></div>})}<p>Os números mostram a carga da fila, sem indicar presença online.</p></section></div>
    <footer className="cx-overview-shortcuts"><span>Atalhos</span><kbd>J</kbd><kbd>K</kbd><span>navegar</span><kbd>Enter</kbd><span>abrir</span><kbd>/</kbd><span>buscar conversa</span><kbd>Ctrl K</kbd><span>comandos</span></footer>
  </div></div></main>;
}
