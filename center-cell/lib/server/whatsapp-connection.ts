import * as core from './core';
import {ensureInboxBoundary,scheduleInboxPreparation,resetInboxBoundary} from './zapi-inbox';
import {CECI_ACTIVATION_POLICY,CECI_ACTIVATION_POLICY_KEY} from './ceci-policy';

/** Shared connection alerts. Legacy UAZAPI checks cannot validate a Z-API session. */
export async function recordZapiConnection(state:string,instanceId:string,reason='',manual=false,options?:{preservePause?:boolean;deferPreparation?:(task:Promise<void>)=>void}){
 const previous=await core.getSetting('check:whatsappWeb'),at=Date.now(),connected=state==='connected';
 const same=previous?.provider==='zapi'&&previous.instanceId===instanceId;
 // The conditional write identifies the connection edge once, even when a
 // status poll and ConnectedCallback arrive together.
 const transition=await core.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE json_extract(settings.value,'$.provider') IS NOT 'zapi' OR json_extract(settings.value,'$.instanceId') IS NOT ? OR json_extract(settings.value,'$.connected') IS NOT ?",'check:whatsappWeb',JSON.stringify({provider:'zapi',instanceId,connected,state,at}),instanceId,connected?1:0);
 if(!transition.meta.changes)await core.run("UPDATE settings SET value=json_set(value,'$.state',?,'$.at',?) WHERE key='check:whatsappWeb' AND json_extract(value,'$.instanceId')=? AND json_extract(value,'$.connected')=?",state,at,instanceId,connected?1:0);
 const manualAt=Number(await core.getSetting('whatsapp:manualDisconnectAt')||0);
 if(!connected&&same&&previous.connected&&!manual&&at-manualAt>30000)await core.setting('whatsapp:disconnectAlert',{id:crypto.randomUUID(),at,provider:'zapi',reason:reason.slice(0,160)});
 if(!connected&&(!same||previous.connected)){await resetInboxBoundary(instanceId);const {recordCeciActivation}=await import('./ceci-inbound');await recordCeciActivation(false,'connection');}
 if(connected){
  await core.setting('whatsapp:manualDisconnectAt',0);await core.setting('whatsapp:disconnectAlert',null);
  const zapi=await import('./zapi');
  if(options?.preservePause&&await core.getSetting('ceci:manualPause')){await core.setting(CECI_ACTIVATION_POLICY_KEY,{revision:CECI_ACTIVATION_POLICY,source:'preserved-pause',at});await zapi.cancelCeciOnConnect();}
  try{
   const start=await core.getSetting('zapi:startOnConnect'),cfg=await core.config();
   // Each newly confirmed connection, including automatic reconnect, adopts
   // the requested policy. Repeated connected polls cannot undo a later pause.
   const newConnection=!!transition.meta.changes;
   if(!options?.preservePause&&(cfg.whatsappMode==='web'||(start?.pending&&start.instanceId===instanceId))&&(newConnection||!start||start.instanceId!==instanceId||start.pending)){
    await core.setting('ceci:manualPause',false);
    if(cfg.whatsappMode!=='web')await core.setting('config',{...cfg,whatsappMode:'web'});
    await zapi.cancelCeciOnConnect();
   }
   // Establish the local time boundary immediately. Provider history is separate.
   await ensureInboxBoundary(instanceId);
   await zapi.setup();
   const {activateCeciForInbound}=await import('./ceci-inbound');
   await activateCeciForInbound(await core.config(),options);
   await core.setting('zapi:startupError',null);
   await scheduleInboxPreparation(instanceId,options?.deferPreparation);
  }catch{await core.setting('zapi:startupError',{at:Date.now(),message:'Não foi possível preparar o recebimento. Use Reparar recebimento para tentar novamente.'});console.warn('zapi_startup_pending');}
 }
 if(manual&&!connected)await core.setting('whatsapp:disconnectAlert',null);
}
