'use client';
import {useState} from 'react';
import {RotateCcw,CalendarClock,Loader2,Check} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {toast} from 'sonner';
import type {SessionMode} from '../lib/ceci-session-policy';
export default function SessionPolicyPanel({policy,onSave}:{policy:{mode:SessionMode;updatedAt:number};onSave:(mode:SessionMode)=>Promise<void>}){
 const [busy,setBusy]=useState(false),daily=policy.mode==='daily';
 const change=async(mode:SessionMode)=>{setBusy(true);try{await onSave(mode);toast.success(mode==='daily'?'Fluxo diário ativado.':'Fluxo anterior restaurado.');}catch(error){toast.error(error instanceof Error?error.message:'Não foi possível salvar.');}finally{setBusy(false);}};
 return <section className="cc-settings-card cc-holiday-settings" aria-label="Fluxo de atendimento da Ceci"><div className="cc-card-heading"><CalendarClock size={21}/><div><h2>Fluxo de atendimento da Ceci</h2><p>Controle quem recebe as novas conversas do WhatsApp.</p></div><span className={'tag '+(daily?'green':'amber')}>{daily?'Fluxo diário ativo':'Fluxo anterior ativo'}</span></div>
  <div className="cc-holiday-date-grid"><div className="cc-settings-card" style={{margin:0,padding:14}}><strong>Fluxo diário {daily?'· Atual':''}</strong><p className="section-description">A Ceci recebe novos contatos e clientes que voltam em outro dia. Atendimentos humanos do mesmo dia e vendas em andamento são respeitados.</p></div><div className="cc-settings-card" style={{margin:0,padding:14}}><strong>Fluxo anterior {!daily?'· Atual':''}</strong><p className="section-description">Regra da versão 104: preserva a atribuição por até 24 horas, conforme o histórico do cliente.</p></div></div>
  <p className="section-description" style={{marginTop:12}}>A mudança vale para as próximas mensagens. Os históricos e orçamentos são preservados. A mudança não reatribui conversas retroativamente. Não é necessário reconectar o WhatsApp.</p>
  <div className="cc-holiday-actions"><Button variant={daily?'outline':'default'} disabled={busy} onClick={()=>void change(daily?'legacy':'daily')}>{busy?<Loader2 size={16} className="spin"/>:daily?<RotateCcw size={16}/>:<Check size={16}/>} {daily?'Voltar ao fluxo anterior':'Ativar fluxo diário'}</Button></div>
 </section>;
}
