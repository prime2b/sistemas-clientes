import * as core from './core';
import {drainCeci} from './ceci-queue';
import {integrationStatus} from './integrations';
import * as zapi from './zapi';
import {ceciAutomationReadiness} from './ceci-activation';
import {productionIncident,blockProduction} from './ceci-production-health';
import {ceciDiagnostic} from '../ceci-diagnostics';

const backgroundBudgetMs=26_000;
const foregroundBudgetMs=60_000;

// A connection or credential update pauses the old configuration. Once both
// services are usable, the next real inbound message starts the assistant.
// An explicit pause in the chatbot panel always wins.
export async function activateCeciForInbound(cfg:Record<string,any>){
  if(await core.getSetting('ceci:manualPause'))return false;
  if(cfg.whatsappMode==='web'){
    if(!(await ceciAutomationReadiness(cfg)).ready)return false;
    if(cfg.enabled)return true;
  }else{
    if(await productionIncident())return false;
    if(cfg.enabled)return true;
    if(!(await integrationStatus(cfg)).ready)return false;
  }
  await core.setting('config',{...cfg,enabled:true});
  cfg.enabled=true;
  return true;
}

export async function claimCeci(conversationId:string,leaseMs=28_000){
  const runId=crypto.randomUUID();
  const now=Date.now();
  const key='ceci:lease:'+conversationId;
  const value=JSON.stringify({runId,expires:now+leaseMs});
  const result=await core.run(
    "INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(json_extract(settings.value,'$.expires') AS INTEGER) < ?",
    key,value,now
  );
  return result.meta.changes?runId:null;
}

export async function processCeci(conversationId:string,options?:{foreground?:boolean}){
  const budget=options?.foreground?foregroundBudgetMs:backgroundBudgetMs;
  const current=await core.one('SELECT channel,status FROM conversations WHERE id=?',conversationId);
  const simulation=current?.channel==='test';
  let generationAt=0,generationMs=0,inboundAt=0;
  return drainCeci<core.CeciReply>({
    now:Date.now,wait:ms=>new Promise(resolve=>setTimeout(resolve,ms)),
    claim:()=>claimCeci(conversationId,budget+2000),
    release:async owner=>{await core.run("DELETE FROM settings WHERE key=? AND json_extract(value,'$.runId')=?",'ceci:lease:'+conversationId,owner);},
    pending:async()=>Number((await core.latestCeciInbound(conversationId))?.seq||0),
    answered:async()=>Number((await core.getSetting('ceci:answered:'+conversationId))?.seq||0),
    generate:async(target,signal)=>{
      const cfg=await core.config();
      if(!simulation){const incident=await productionIncident();if(incident)throw new Error(incident.reason);if(!cfg.enabled||await core.getSetting('ceci:manualPause'))throw new Error('CECI_STOPPED');}
      generationAt=Date.now();inboundAt=Number((await core.latestCeciInbound(conversationId))?.created||generationAt);
      await core.setting(simulation?'playground:state:'+conversationId:'check:ceciReply',{state:'processing',at:generationAt});
      const reply=await core.chatReply(conversationId,{target,signal});generationMs=Date.now()-generationAt;return reply;
    },
    publish:async reply=>{
      if(!simulation){const incident=await productionIncident();if(incident)throw new Error(incident.reason);if(!(await core.config()).enabled||await core.getSetting('ceci:manualPause'))throw new Error('CECI_STOPPED');}
      await core.publishCeciReply(conversationId,reply);
      await core.setting(simulation?'playground:state:'+conversationId:'check:ceciReply',{state:'answered',at:Date.now(),queueMs:Math.max(0,generationAt-inboundAt),generationMs,deliveryMs:Math.max(0,Date.now()-generationAt-generationMs),durationMs:Math.max(0,Date.now()-inboundAt)});
    },
    fail:async(error,target)=>{
      const reason=error instanceof Error?error.message==='CECI_TIMEOUT'?'timeout':error.message:'unknown';
      console.warn('ceci_reply_failed',reason);
      if(!simulation&&!await productionIncident())await blockProduction(reason);
      const c=await core.one('SELECT * FROM conversations WHERE id=?',conversationId);
      if(c?.status!=='bot')return;
      const cfg=await core.config();
      if(!simulation&&(!cfg.enabled||await core.getSetting('ceci:manualPause')))return;
      const previous=await core.getSetting('ceci:retry:'+conversationId);
      const attempts=previous?.target===target?Number(previous.attempts||0)+1:1;
      await core.setting('ceci:retry:'+conversationId,{target,reason,attempts,at:Date.now()});
      // Production failures become a human queue entry. Never send technical
      // fallback text to the customer, or mark a failed reply as answered.
      if(!simulation){
        const progress=await core.getSetting('ceci:progress:'+conversationId);
        if(progress?.target===target&&progress?.value?.memory)await core.setting('ceci:memory:'+conversationId,progress.value.memory);
        const moved=await core.run("UPDATE conversations SET status='human',updated=? WHERE id=? AND status='bot'",Date.now(),conversationId);
        if(moved.meta.changes)await core.addMessage(conversationId,'note','Encaminhamento para a equipe: '+ceciDiagnostic(reason),'saved','ceci-failure-'+conversationId+'-'+target);
      }
      await core.setting(simulation?'playground:state:'+conversationId:'check:ceciReply',{state:'retryable',reason,at:Date.now()});
    }
  },budget,simulation?undefined:{initial:150,quiet:250,maxSettle:900});
}
export async function canResumeCeciValidation(id:string){
  const c=await core.one('SELECT channel,status FROM conversations WHERE id=?',id);
  if(c?.channel!=='test')return false;
  if(c.status==='bot')return !!await core.getSetting('ceci:retry:'+id);
  if(c.status!=='human')return false;
  const note=await core.one("SELECT rowid AS seq,body FROM messages WHERE conversation_id=? AND role='note' AND deleted_at=0 ORDER BY rowid DESC LIMIT 1",id);
  if(!String(note?.body||'').startsWith('A Ceci não concluiu a resposta automática.'))return false;
  return !await core.one("SELECT id FROM messages WHERE conversation_id=? AND role='agent' AND rowid>? AND deleted_at=0 LIMIT 1",id,note!.seq);
}
export async function resumeCeciValidation(id:string){
  if(!await canResumeCeciValidation(id))throw new Error('CECI_NOT_RESUMABLE');
  const diagnostic=await core.getSetting('ceci:modelDiagnostic:'+id);
  if(Number(diagnostic?.retryAt||0)>Date.now())throw new Error('CECI_RETRY_LATER');
  await core.run("UPDATE conversations SET status='bot',assigned='' WHERE id=? AND channel='test'",id);
  await core.setting('ceci:answered:'+id,{seq:0});
  return processCeci(id,{foreground:true});
}
