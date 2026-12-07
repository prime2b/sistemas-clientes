import * as core from './core';
import * as zapi from './zapi';
import {productionIncident} from './ceci-production-health';
import {ensureInboxBoundary,scheduleInboxPreparation} from './zapi-inbox';
import {CECI_ACTIVATION_POLICY,CECI_ACTIVATION_POLICY_KEY} from './ceci-policy';

/** Runtime prerequisites, independent of historical test/first-message badges. */
export async function ceciAutomationReadiness(cfg:Record<string,any>){
 const blockers:string[]=[];
 if(cfg.whatsappMode!=='web')return {ready:false,blockers:['Selecione a conexão do WhatsApp pela Z-API.']};
 const [incident,openai,erp,catalog,credentials,webhook,connection]=await Promise.all([
  productionIncident(),core.secret('OPENAI_API_KEY'),core.secret('MERCADOPHONE_API_KEY'),core.one('SELECT 1 AS present FROM products LIMIT 1'),zapi.credentialsReady(),zapi.webhookConfigured(),zapi.connection()
 ]);
 if(incident)blockers.push(incident.message);
 if(!openai)blockers.push('Configure a chave da IA.');
 if(!erp)blockers.push('Configure a conexão com o MercadoPhone.');
 if(!catalog?.present)blockers.push('Sincronize o catálogo de produtos.');
 if(!credentials)blockers.push('Complete as credenciais da Z-API.');
 if(!webhook)blockers.push('Configure o recebimento de mensagens.');
 if(!connection?.connected)blockers.push('Conecte o WhatsApp pelo QR Code.');

 return {ready:blockers.length===0,blockers,incident};
}

export async function activationPolicyCurrent(){return (await core.getSetting(CECI_ACTIVATION_POLICY_KEY))?.revision===CECI_ACTIVATION_POLICY;}
/** One-time adoption requested by the owner: clear obsolete pause only after
 * confirmed connected readiness. A new operator intent is atomic with its marker. */
export async function adoptConnectedActivationPolicy(){
 if(await activationPolicyCurrent())return;
 const at=Date.now(),instance=await zapi.instanceId();
 const write=core.db().prepare("INSERT INTO settings(key,value) SELECT ?,? WHERE NOT EXISTS(SELECT 1 FROM settings WHERE key=? AND json_extract(value,'$.revision')=?) ON CONFLICT(key) DO UPDATE SET value=excluded.value");
 await core.db().batch([
  write.bind('ceci:manualPause','false',CECI_ACTIVATION_POLICY_KEY,CECI_ACTIVATION_POLICY),
  write.bind('zapi:startOnConnect',JSON.stringify({instanceId:instance,pending:false,at}),CECI_ACTIVATION_POLICY_KEY,CECI_ACTIVATION_POLICY),
  core.db().prepare("UPDATE settings SET value=json_set(value,'$.enabled',json('true')) WHERE key='config' AND json_extract(value,'$.whatsappMode')='web' AND NOT EXISTS(SELECT 1 FROM settings WHERE key=? AND json_extract(value,'$.revision')=?) AND NOT EXISTS(SELECT 1 FROM settings WHERE key='ceci:productionIncident' AND json_extract(value,'$.active')=1)").bind(CECI_ACTIVATION_POLICY_KEY,CECI_ACTIVATION_POLICY),
  write.bind(CECI_ACTIVATION_POLICY_KEY,JSON.stringify({revision:CECI_ACTIVATION_POLICY,source:'connected-adoption',at}),CECI_ACTIVATION_POLICY_KEY,CECI_ACTIVATION_POLICY)
 ]);
}
/** Refresh a missed connection callback in the authenticated dashboard or
 * existing scheduled worker. Lease keeps polling bounded across all operators. */
export async function reconcileConnectedCeci(defer?:(task:Promise<void>)=>void){
 let cfg=await core.config();if(cfg.whatsappMode!=='web'||!await zapi.credentialsReady())return cfg;
 const [connection,current,paused]=await Promise.all([zapi.connection(),activationPolicyCurrent(),core.getSetting('ceci:manualPause')]);
 const fresh=!!connection&&Date.now()-Number(connection.at||0)<60_000;
 let needPrepare=false;
 if(fresh&&connection?.connected){
  const instance=await zapi.instanceId();await ensureInboxBoundary(instance);needPrepare=!await zapi.webhookConfigured();
  if(!current||!cfg.enabled&&!paused||!await core.getSetting('check:ceciActivation')){const {activateCeciForInbound}=await import('./ceci-inbound');if(await activateCeciForInbound(cfg))cfg=await core.config();}
  if(!needPrepare){const startup=await core.getSetting('zapi:startupError');if(startup)await core.setting('zapi:startupError',null);await scheduleInboxPreparation(instance,defer);}
 }
 if(!fresh||needPrepare){
  const now=Date.now(),lease='ceci:connectionReconcile',claim=await core.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE COALESCE(CAST(json_extract(settings.value,'$.expires') AS INTEGER),0)<?",lease,JSON.stringify({expires:now+(needPrepare?15_000:60_000)}),now);
  if(claim.meta.changes){
   const task=zapi.status().then(()=>{}).catch(()=>{console.warn('ceci_connection_reconcile_pending');});
   // The first adoption returns the confirmed state rather than a stale paused
   // value. Later routine status checks run in the background.
   if(defer&&current)defer(task);else{await task;cfg=await core.config();}
  }
 }
 return cfg;
}
