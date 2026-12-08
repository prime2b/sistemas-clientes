import * as core from './core';
import * as zapi from './zapi';
import {INITIAL_HOLIDAY,holidayState,holidayNoticeText,type HolidayWindow} from '../holiday';
const key='holiday:window';
export async function currentHoliday(){let saved=await core.getSetting(key);if(!saved){await core.run('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)',key,JSON.stringify(INITIAL_HOLIDAY));saved=await core.getSetting(key);}const window=saved&&typeof saved.enabled==='boolean'&&Number.isFinite(saved.startsAt)&&Number.isFinite(saved.endsAt)&&typeof saved.id==='string'&&typeof saved.message==='string'?saved as HolidayWindow:INITIAL_HOLIDAY;return holidayState(window);}
export async function activeHoliday(){const window=await currentHoliday();return window.state==='active'?window:null;}
export async function saveHoliday(input:{enabled:boolean;startsAt:number;endsAt:number;message:string}){
 const previous=await currentHoliday(),now=Date.now(),message=input.message.trim();
 if(!input.enabled){await core.setting(key,{id:previous.id,enabled:false,startsAt:previous.startsAt,endsAt:previous.endsAt,message:previous.message});return currentHoliday();}
 if(!Number.isSafeInteger(input.startsAt)||!Number.isSafeInteger(input.endsAt)||input.endsAt<=Math.max(input.startsAt,now)||input.endsAt-input.startsAt>90*86400000||input.startsAt<now-90*86400000||!message||message.length>800)throw new Error('HOLIDAY_INVALID');
 // Edits of the same closure must not send a second notice to the same contact.
 const overlaps=input.startsAt<previous.endsAt&&input.endsAt>previous.startsAt&&previous.endsAt>now;
 const window:HolidayWindow={enabled:true,startsAt:input.startsAt,endsAt:input.endsAt,id:overlaps?previous.id:crypto.randomUUID(),message};await core.setting(key,window);return currentHoliday();
}
/** Prevent the normal queue from retrying inbound messages intentionally handled
 * during a closure, while retaining every message in the transcript. */
export async function markHolidayObserved(conversationId:string,seq:number){
 if(!seq)return;
 await core.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE COALESCE(CAST(json_extract(settings.value,'$.seq') AS INTEGER),0)<?",'ceci:answered:'+conversationId,JSON.stringify({seq,holiday:true}),seq);
}
/** Atomic per-window claim across the canonical phone and any observed alias.
 * Claim before sending, so a redelivery/uncertain provider result never spams. */
export async function sendHolidayNotice(window:HolidayWindow,conversationId:string,instance:string,phones:string[],inboundId:string){
 if((await activeHoliday())?.id!==window.id)return;
 const contacts=[...new Set(phones.filter(Boolean))];if(!contacts.length)return;
 const keys=contacts.map(phone=>'holiday:notice:'+window.id+':'+instance+':'+phone),primary=keys[0],token=crypto.randomUUID(),at=Date.now(),value=JSON.stringify({token,at,state:'sending',endsAt:window.endsAt});
 const db=core.db(),placeholders=keys.map(()=>'?').join(',');
 const claims=await db.batch([db.prepare(`INSERT OR IGNORE INTO settings(key,value) SELECT ?,? WHERE NOT EXISTS(SELECT 1 FROM settings WHERE key IN (${placeholders}))`).bind(primary,value,...keys),...keys.slice(1).map(alias=>db.prepare("INSERT OR IGNORE INTO settings(key,value) SELECT ?,? WHERE EXISTS(SELECT 1 FROM settings WHERE key=? AND json_extract(value,'$.token')=?)").bind(alias,value,primary,token))]);
 if(!claims[0]?.meta.changes)return;
 const update=async(state:string)=>{await db.batch(keys.map(k=>db.prepare("UPDATE settings SET value=json_set(value,'$.state',?,'$.at',?) WHERE key=? AND json_extract(value,'$.token')=?").bind(state,Date.now(),k,token)));};
 try{
  const current=await activeHoliday(),c=await core.one('SELECT id,phone FROM conversations WHERE id=?',conversationId);
  const inbound=await core.one('SELECT rowid AS seq FROM messages WHERE id=? AND conversation_id=? AND deleted_at=0',inboundId,conversationId);
  if(current?.id!==window.id||!c||!inbound){await update('cancelled');return;}
  // If the team already answered this inbound, do not interrupt the operator.
  if(await core.one("SELECT id FROM messages WHERE conversation_id=? AND role='agent' AND deleted_at=0 AND rowid>? LIMIT 1",conversationId,inbound.seq)){await update('human_answered');return;}
  const message=holidayNoticeText(current),providerId=await zapi.send(c.phone,message);
  await core.addMessage(conversationId,'assistant',message,'accepted','holiday-notice-'+window.id+'-'+token,undefined,{id:'',name:'Ceci · Feriado'},providerId);
  await update('sent');console.info('holiday_notice_sent');
 }catch{await update('uncertain');await core.addMessage(conversationId,'note','Não foi possível confirmar o envio do aviso de feriado. A equipe pode conferir o WhatsApp.','saved','holiday-uncertain-'+window.id+'-'+token);console.warn('holiday_notice_unconfirmed');}
}
