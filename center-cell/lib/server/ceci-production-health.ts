import * as core from './core';
import {ceciDiagnostic} from '../ceci-diagnostics';
import {requestCeciModel} from './ceci-model-client';

const blocking=new Set(['CECI_MODEL_CREDITS','CECI_MODEL_QUOTA','CECI_MODEL_SPEND','CECI_MODEL_USAGE','CECI_MODEL_LIMIT','CECI_MODEL_AUTH','CECI_MODEL_ACCESS','CECI_MODEL_REQUEST','CECI_MODEL_UNAVAILABLE']);
const key='ceci:productionIncident';
export async function productionIncident(){
 const saved=await core.getSetting(key);
 if(saved)return saved.active?{reason:String(saved.reason),at:Number(saved.at),message:ceciDiagnostic(String(saved.reason))}:null;
 // Adopt the latest real failure from versions that did not have a circuit breaker.
 const last=await core.getSetting('check:ceciReply');
 return last?.state==='retryable'&&blocking.has(last.reason)?{reason:last.reason,at:Number(last.at),message:ceciDiagnostic(last.reason)}:null;
}
export async function blockProduction(reason:string){
 if(!blocking.has(reason))return false;
 await core.setting(key,{active:true,reason,at:Date.now()});return true;
}
/** Explicit administrator test, with no customer data or WhatsApp sends. */
export async function verifyProductionModel(cfg:Record<string,any>,options?:{timeoutMs?:number}){
 const at=Date.now(),credential=await core.secret('OPENAI_API_KEY');
 if(!credential)return {ok:false,at,message:'Configure a chave da OpenAI.'};
 const lease='ceci:productionProbe',owner=crypto.randomUUID();
 const lock=await core.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE COALESCE(CAST(json_extract(settings.value,'$.expires') AS INTEGER),0)<?",lease,JSON.stringify({owner,expires:at+35000}),at);
 if(!lock.meta.changes)return {ok:false,at,message:'Já existe uma verificação da IA em andamento.'};
 try{
  const data=await requestCeciModel({key:credential,payload:{model:cfg.model,store:false,reasoning:{effort:'low'},max_output_tokens:128,input:'Responda somente OK.'},signal:AbortSignal.timeout(options?.timeoutMs||25000)});
  if(data.status!=='completed'||!Array.isArray(data.output)||!data.output.some((o:Record<string,any>)=>o.type==='message'&&o.content?.some((part:Record<string,any>)=>part.type==='output_text'&&typeof part.text==='string'&&part.text.trim())))throw new Error('CECI_MODEL_TEMPORARY');
  if(credential!==await core.secret('OPENAI_API_KEY')||cfg.model!==(await core.config()).model)return {ok:false,at,message:'A configuração mudou durante o teste. Verifique novamente.'};
  // Do not clear a newer concurrent refusal. A successful response is stronger than GET /models.
  const changed=await core.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE COALESCE(CAST(json_extract(settings.value,'$.at') AS INTEGER),0)<=?",key,JSON.stringify({active:false,at:Date.now()}),at);
  if(!changed.meta.changes)return {ok:false,at,message:'Uma nova falha ocorreu durante a verificação. Tente novamente.'};
  return {ok:true,at:Date.now(),label:cfg.model,message:'Resposta real do modelo de produção confirmada. A Ceci retoma novas conversas se o canal estiver pronto e habilitado; a equipe mantém os atendimentos em andamento.'};
 }catch(error){const reason=error instanceof Error?error.message:'CECI_MODEL_TEMPORARY';await blockProduction(reason);return {ok:false,at:Date.now(),message:ceciDiagnostic(reason)};}
 finally{await core.run("DELETE FROM settings WHERE key=? AND json_extract(value,'$.owner')=?",lease,owner);}
}

/** Recover the previous version's failed conversations without replaying them. */
export async function reconcileFailedProductionConversations(){
 const {activeHoliday}=await import('./holiday');if(await activeHoliday())return;
 const incident=await productionIncident(),now=Date.now();
 const rows=incident?await core.all("SELECT c.id FROM conversations c JOIN settings s ON s.key='ceci:retry:'||c.id WHERE c.channel='whatsapp_web' AND c.status='bot' LIMIT 100"):[];
 for(const row of rows){
  const changed=await core.run("UPDATE conversations SET status='human',updated=? WHERE id=? AND status='bot'",now,row.id);
  if(changed.meta.changes)await core.addMessage(row.id,'note','Encaminhamento para a equipe: '+incident!.message,'saved','ceci-incident-'+row.id+'-'+incident!.at);
 }
 // Also recover a worker interrupted before it can save its failure. No replay.
 const abandoned=await core.all(`WITH queued AS (SELECT c.id,(SELECT MAX(m.rowid) FROM messages m WHERE m.conversation_id=c.id AND m.role='user' AND m.deleted_at=0 AND m.author_id!='whatsapp-social') AS seq FROM conversations c LEFT JOIN settings l ON l.key='ceci:lease:'||c.id WHERE c.channel='whatsapp_web' AND c.status='bot' AND c.last_inbound>0 AND c.last_inbound<? AND COALESCE(CAST(json_extract(l.value,'$.expires') AS INTEGER),0)<?) SELECT q.id,q.seq FROM queued q LEFT JOIN settings a ON a.key='ceci:answered:'||q.id WHERE q.seq>COALESCE(CAST(json_extract(a.value,'$.seq') AS INTEGER),0) AND NOT EXISTS(SELECT 1 FROM messages n WHERE n.conversation_id=q.id AND n.deleted_at=0 AND n.role IN ('agent','assistant') AND n.rowid>q.seq) LIMIT 100`,now-60000,now);
 for(const row of abandoned){
  const changed=await core.run("UPDATE conversations SET status='human',updated=? WHERE id=? AND status='bot' AND last_inbound<? AND NOT EXISTS(SELECT 1 FROM settings WHERE key=? AND CAST(json_extract(value,'$.expires') AS INTEGER)>=?)",now,row.id,now-60000,'ceci:lease:'+row.id,now);
  if(changed.meta.changes)await core.addMessage(row.id,'note','Encaminhamento para a equipe: a resposta automática não foi concluída. Confira o histórico antes de responder.','saved','ceci-abandoned-'+row.id+'-'+row.seq);
 }
}
