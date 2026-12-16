'use client';
import {useState} from 'react';
import {FileText} from 'lucide-react';
import {toast} from 'sonner';
import {Button} from '@/components/ui/button';
import {holidayDate} from '../lib/holiday';

type Status={mode:'mercadophone'|'central';enabledAt:number;last?:{checkedAt:number;sent:number;review:number;existing:number;found:number;problem?:string}};
export default function SaleReceiptPanel({status,onMode,onCheck}:{status:Status;onMode:(mode:Status['mode'],confirmed:boolean)=>Promise<void>;onCheck:()=>Promise<{ready:number;listed:number}>}){
 const [busy,setBusy]=useState(''),[confirm,setConfirm]=useState(false),[check,setCheck]=useState<{ready:number;listed:number}|null>(null);
 const central=status.mode==='central';
 const change=async()=>{
   setBusy('mode');
   try{await onMode(central?'mercadophone':'central',confirm);setConfirm(false);toast.success(central?'A central voltou a apenas registrar os recibos.':'Envio ativado para novos comprovantes.');}
   catch(error){toast.error(error instanceof Error?error.message:'Não foi possível salvar.');}
   finally{setBusy('');}
 };
 const inspect=async()=>{setBusy('test');try{setCheck(await onCheck());}catch(error){toast.error(error instanceof Error?error.message:'Não foi possível consultar o MercadoPhone.');}finally{setBusy('');}};
 return <section className="cc-settings-card cc-holiday-settings" aria-label="Comprovantes de venda">
  <div className="cc-card-heading"><FileText size={21}/><div><h2>Comprovantes de venda</h2><p>Recibos do MercadoPhone na conversa do cliente.</p></div><span className={'tag '+(central?'green':'grey')}>{central?'Envio pela central':'Envio pelo MercadoPhone'}</span></div>
  <p className="section-description">{central?'A central verifica novos comprovantes a cada 15 minutos e envia o PDF original quando a venda está concluída e o cliente foi confirmado na conversa.':'Se o MercadoPhone enviar o recibo pelo mesmo WhatsApp da loja, o PDF aparece na conversa automaticamente.'}</p>
  {!central&&<label style={{display:'flex',gap:8,alignItems:'flex-start',marginBlock:12}}><input type="checkbox" checked={confirm} disabled={!!busy} onChange={e=>setConfirm(e.target.checked)}/>Desativei o envio automático no MercadoPhone e quero que a central envie os próximos recibos.</label>}
  {status.last&&central&&<div role="status" className="section-description"><p>Última verificação: {holidayDate(status.last.checkedAt)} · {status.last.sent} enviado(s), {status.last.review} para conferência.</p>{status.last.problem&&<p>{status.last.problem}</p>}</div>}
  {check&&<p role="status" className="section-description">{check.ready?check.ready+' PDF(s) de recibo encontrado(s) nos '+check.listed+' anexos recentes. Nenhuma mensagem foi enviada.':'Nenhum PDF de recibo identificado nos anexos recentes. A central precisa que o MercadoPhone disponibilize o PDF vinculado à venda para enviá-lo.'}</p>}
  <div className="cc-holiday-actions"><Button variant="outline" disabled={!!busy} onClick={()=>void inspect()}>{busy==='test'?'Consultando…':'Verificar PDFs no MercadoPhone'}</Button><Button disabled={!!busy||!central&&!confirm} onClick={()=>void change()}>{busy==='mode'?'Salvando…':central?'Desativar envio pela central':'Ativar envio pela central'}</Button></div>
 </section>;
}
