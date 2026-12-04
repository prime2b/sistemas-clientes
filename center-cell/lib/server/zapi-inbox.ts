import * as core from './core';
import * as zapi from './zapi';
import {CECI_SESSION_IDLE_MS} from './ceci-policy';
const boundaryKey='zapi:inboxBoundary';
export function messageMoment(value:unknown){const n=Number(value);return Number.isFinite(n)&&n>0?(n<1e12?n*1000:n):0;}
export function contactKey(value:unknown){const raw=String(value||'').replace(/@s\.whatsapp\.net$/,'');return /^\d{10,15}$/.test(raw)?raw:/^\d{8,25}@lid$/.test(raw)?'lid:'+raw.slice(0,-4):'';}
export async function inboxBoundary(instance:string){const saved=await core.getSetting(boundaryKey);return saved?.instance===instance?saved:null;}
export async function resetInboxBoundary(instance:string){await core.setting(boundaryKey,{instance,offline:true,ready:false});}
/** Bounded pages per status check, no messages sent. Concurrent checks share the cursor. */
export async function prepareZapiInbox(instance:string){
 const now=Date.now(),lease='zapi:inboxPreparation',owner=crypto.randomUUID();
 const lock=await core.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE COALESCE(CAST(json_extract(settings.value,'$.expires') AS INTEGER),0)<?",lease,JSON.stringify({owner,expires:now+20000}),now);
 if(!lock.meta.changes)return;
 try{
  let boundary=await inboxBoundary(instance);
  if(!boundary||boundary.offline){boundary={instance,epoch:now,page:1,ready:false};await core.setting(boundaryKey,boundary);}
  if(boundary.ready)return;
  const size=100;
  for(let count=0;count<4&&!boundary.ready&&Date.now()-now<8000;count++){
  const page=Number(boundary.page||1);
  const rows=await zapi.call('/chats?page='+page+'&pageSize='+size);
  if(!Array.isArray(rows)||rows.length>size||rows.some(row=>!row||typeof row.phone!=='string'))throw new Error('INVALID_CHAT_LIST');
  if((await inboxBoundary(instance))?.epoch!==boundary.epoch)return;
  const statements:D1PreparedStatement[]=[];
  for(const row of rows){
   const phone=contactKey(row.phone),last=messageMoment(row.lastMessageTime);
   if(!phone||row.isGroup===true||row.isGroup==='true'||last&&last<now-CECI_SESSION_IDLE_MS)continue;
   // A recent conversation at connection time may belong to a human outside this panel.
   statements.push(core.db().prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('zapi:protected:'+instance+':'+phone,JSON.stringify({epoch:boundary.epoch,at:last||now})));
  }
  for(let i=0;i<statements.length;i+=50)await core.db().batch(statements.slice(i,i+50));
  const next={...boundary,page:page+1,ready:rows.length<size};
  const changed=await core.run("UPDATE settings SET value=? WHERE key=? AND json_extract(value,'$.epoch')=?",JSON.stringify(next),boundaryKey,boundary.epoch);
  if(!changed.meta.changes)return;boundary=next;
  }
 }finally{await core.run("DELETE FROM settings WHERE key=? AND json_extract(value,'$.owner')=?",lease,owner);}
}
const resetKey=(instance:string,phone:string)=>'zapi:reset:'+instance+':'+phone;
/** Preserve the deletion boundary across recreated conversation IDs and observed LIDs. */
export async function contactResetAt(instance:string,phones:string[]){
 const resets=await Promise.all([...new Set(phones.filter(Boolean))].map(phone=>core.getSetting(resetKey(instance,phone))));
 return Math.max(0,...resets.map(r=>Number(r?.at||0)));
}
export async function deletionBoundaries(c:Record<string,any>,at:number){
 if(c.channel!=='whatsapp_web')return [];
 const instance=await zapi.instanceId(),phone=String(c.phone||'');if(!instance||!phone)return [];
 const aliases=await core.all("SELECT key FROM settings WHERE key LIKE ? AND CASE WHEN json_valid(value) THEN json_extract(value,'$.phone') END=?",'zapi:contact:'+instance+':%',phone);
 const contacts=[phone,...aliases.map(r=>contactKey(String(r.key).slice(('zapi:contact:'+instance+':').length))).filter(Boolean)];
 return [...new Set(contacts)].map(contact=>core.db().prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(resetKey(instance,contact),JSON.stringify({at})));
}
export async function protectedContact(instance:string,phones:string[],conversationId?:string,options?:{resetAt?:number;knownAt?:number}){
 const boundary=await inboxBoundary(instance);if(!boundary?.ready)return true;
 const resetAt=options?.resetAt??await contactResetAt(instance,phones);const knownAt=Number(options?.knownAt||0);
 const released=conversationId?await core.getSetting('zapi:released:'+conversationId):null;
 if(released?.epoch===boundary.epoch)return false;
 for(const phone of new Set(phones.filter(Boolean))){const saved=await core.getSetting('zapi:protected:'+instance+':'+phone);if(saved?.epoch===boundary.epoch&&Number(saved.at||0)>Math.max(resetAt,knownAt)&&Date.now()-Number(saved.at||0)<CECI_SESSION_IDLE_MS)return true;}
 return false;
}
export async function releaseContact(conversationId:string){const instance=await zapi.instanceId(),boundary=await inboxBoundary(instance);if(boundary?.ready)await core.setting('zapi:released:'+conversationId,{epoch:boundary.epoch});}

/** Clearly context-dependent replies cannot start a new automated quote. */
export function continuationWithoutContext(text:string){
 const value=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[.!?,]+$/,'');
 return /^(?:ok+|sim|nao|beleza+a*|ta bom|certo|combinado|obrigad[oa]|por favor|vlw|valeu|fechado|perfeito|teste)(?:\s+(?:por favor|obrigad[oa]|valeu))?$/.test(value)||/^(?:manda|pode|quero|vou|consegue)\s+(?:entregar|separar|mandar|retirar|enviar|buscar)\b/.test(value)||/^(?:os dois|as duas|esse|essa|aquele|aquela|a primeira|o primeiro)\b/.test(value);
}
