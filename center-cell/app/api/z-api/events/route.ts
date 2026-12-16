import {nativeReceiptId,receiptAuthor} from '../../../../lib/sale-receipts';
import {waitUntil} from 'cloudflare:workers';
import * as core from '../../../../lib/server/core';
import * as zapi from '../../../../lib/server/zapi';
import {recordZapiConnection} from '../../../../lib/server/whatsapp-connection';
import {activateCeciForInbound,processCeci} from '../../../../lib/server/ceci-inbound';
import {ensureInboxBoundary,messageMoment,protectedContact,continuationWithoutContext,clearConversationOpening,contactResetAt,protectObservedHumanContact,classifyCeciHold} from '../../../../lib/server/zapi-inbox';
import {productionIncident} from '../../../../lib/server/ceci-production-health';
import {inboundMedia,rememberIncomingMedia,archiveIncomingMedia} from '../../../../lib/server/chat-media';
import {mediaBody,parseMedia} from '../../../../lib/chat-media';
import {shouldRestartWithCeci} from '../../../../lib/server/ceci-policy';
import {activeHoliday,markHolidayObserved,sendHolidayNotice} from '../../../../lib/server/holiday';
import {sessionPolicy,routeDailyInbound} from '../../../../lib/server/daily-inbox';
export const dynamic='force-dynamic';
const ok=()=>new Response('OK',{headers:{'Cache-Control':'no-store'}});
function equals(a:string,b:string){if(!b||a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
export async function POST(request:Request){
 if(!equals(new URL(request.url).searchParams.get('key')||'',await core.secret('ZAPI_WEBHOOK_SECRET')))return new Response('Forbidden',{status:403});
 if(Number(request.headers.get('content-length')||0)>150000)return new Response('Too large',{status:413});
 const raw=await request.text();if(raw.length>150000)return new Response('Too large',{status:413});
 let p:Record<string,any>;try{p=JSON.parse(raw);if(!p||typeof p!=='object'||Array.isArray(p))throw 0;}catch{return new Response('Invalid JSON',{status:400});}
 const instance=await zapi.instanceId();if(!equals(String(p.instanceId||''),instance))return new Response('Forbidden',{status:403});
 try{
  if(p.type==='ConnectedCallback'||p.connected===true){await recordZapiConnection('connected',instance,'',false,{deferPreparation:waitUntil});return ok();}
  if(p.type==='DisconnectedCallback'||p.disconnected===true){await recordZapiConnection('offline',instance,'A Z-API informou a desconexão do aparelho.');return ok();}
  if(p.type==='MessageStatusCallback'){if(!p.isGroup&&Array.isArray(p.ids))for(const id of p.ids.slice(0,100))await zapi.receipt(String(id),String(p.status||''));return ok();}
  if(p.type!=='ReceivedCallback'||p.isGroup===true||p.isNewsletter===true||p.isEdit===true||p.waitingMessage===true||p.broadcast===true||p.isStatusReply===true||p.reaction)return ok();
  const own=p.fromMe===true;
  const attachment=inboundMedia(p),nativeSale=own?nativeReceiptId(attachment?.media):null;
  // Keep ignoring API echoes except for store receipts not already linked locally.
  if(p.fromApi===true&&!nativeSale)return ok();
  const rawPhone=String(p.phone||p.chatLid||'').replace(/@s\.whatsapp\.net$/,''),rawId=String(p.messageId||'');if(!/^(?:\d{10,15}|\d{8,25}@lid)$/.test(rawPhone)||!rawId||rawId.length>250)return ok();
  const privateId=String(p.chatLid||(!own?p.senderLid:'')||'');
  const lid=/^\d{8,25}@lid$/.test(privateId)?privateId:rawPhone.endsWith('@lid')?rawPhone:'';
  const alias=lid?'lid:'+lid.slice(0,-4):'',mapKey='zapi:contact:'+instance+':'+lid;
  // Only associate a private ID with a number when the provider supplies both.
  const known=lid?await core.getSetting(mapKey):null,phone=rawPhone.endsWith('@lid')?known?.phone||alias:rawPhone;
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(instance+':'+rawId));const id='zapi-'+[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');
  const lease='zapi:inbound:'+instance+':'+(alias||phone),leaseToken=crypto.randomUUID(),now=Date.now();
  const claimed=await core.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(json_extract(settings.value,'$.expires') AS INTEGER)<?",lease,JSON.stringify({token:leaseToken,expires:now+30000}),now);
  if(!claimed.meta.changes)return new Response('Retry later',{status:503});
  try{
  if(lid&&!rawPhone.endsWith('@lid'))await core.setting(mapKey,{phone:rawPhone});
  const linked=own?await core.getSetting('zapi:message:'+instance+':'+rawId):null;
  if(linked&&(!nativeSale||linked.id!==id))return ok();
  const moment=messageMoment(p.momment),resetAt=await contactResetAt(instance,[phone,alias]);
  // An explicitly deleted conversation must not be resurrected by a delayed or repeated event.
  if(resetAt&&(!moment||moment<resetAt))return ok();
  const existing=await core.one('SELECT conversation_id,media_data,deleted_at FROM messages WHERE id=?',id);
  // Never use replayed events to initiate or retry a customer response.
  if(existing){if(attachment&&!existing.deleted_at){const current=parseMedia(existing.media_data);if(!current||current.state!=='ready'&&attachment.source){const media=await rememberIncomingMedia(id,attachment);await core.run('UPDATE messages SET media_data=? WHERE id=? AND deleted_at=0',JSON.stringify(nativeSale?{...media,saleReceiptId:nativeSale}:media),id);if(attachment.source)waitUntil(archiveIncomingMedia(id));}}return ok();}
  const boundary=await ensureInboxBoundary(instance),fresh=!!boundary&&!boundary.offline&&Number(boundary.epoch)>0&&moment>=Number(boundary.epoch)&&moment>=now-5*60_000&&moment<=now+60_000;
  if(!own)await core.setting('check:whatsappWebReceived',{provider:'zapi',instanceId:instance,at:Date.now()});
  const holiday=await activeHoliday();
  const daily=!holiday&&(await sessionPolicy()).mode==='daily';
  let c=await core.one("SELECT * FROM conversations WHERE (phone=? OR phone=?) AND channel='whatsapp_web' ORDER BY updated DESC LIMIT 1",phone,alias||phone);
  if(c&&c.phone!==phone){await core.run('UPDATE conversations SET phone=? WHERE id=?',phone,c.id);c.phone=phone;}
  const captionedSticker=attachment?.media.kind==='sticker'&&!!attachment.media.caption;
  const text=captionedSticker?attachment!.media.caption:typeof p.text?.message==='string'?p.text.message.trim().slice(0,4000):'';
  const media=attachment?(nativeSale&&(!moment||moment>now+60_000||now-moment>24*60*60_000||!c&&!fresh)?undefined:await rememberIncomingMedia(id,attachment)):undefined;
  const archive=()=>{if(attachment?.source)waitUntil(archiveIncomingMedia(id));};
  if(nativeSale&&!media)return ok();
  if(nativeSale&&media){
    // Mirror what the store has already sent. Never reply or reopen a
    // conversation just because its provider delivers the receipt callback.
    if(!moment||moment>now+60_000||now-moment>24*60*60_000||!c&&!fresh)return ok();
    const cid=c?.id||crypto.randomUUID();
    if(!c)await core.run('INSERT INTO conversations(id,name,phone,channel,status,updated) VALUES(?,?,?,?,?,?)',cid,String(p.chatName||phone).slice(0,100),phone,'whatsapp_web','human',moment);
    const prior=await core.one("SELECT id,status,media_data FROM messages WHERE conversation_id=? AND role='agent' AND deleted_at=0 AND CASE WHEN json_valid(media_data) THEN CAST(json_extract(media_data,'$.saleReceiptId') AS INTEGER) END=? LIMIT 1",cid,nativeSale);
    if(!prior){
      const receipt={...media,saleReceiptId:nativeSale};
      await core.addMessage(cid,'agent',mediaBody(receipt),'accepted',id,undefined,receiptAuthor,undefined,receipt,Math.min(moment,now));
      archive();await zapi.linkMessage(rawId,id);
    }else if(prior.status==='sending'||prior.status==='unknown'){
      await zapi.linkMessage(rawId,prior.id);
      await core.run("UPDATE messages SET status='accepted' WHERE id=? AND status IN ('sending','unknown')",prior.id);
      await core.run('DELETE FROM settings WHERE key=?','media:source:'+id);
    }else if(prior.id!==id)await core.run('DELETE FROM settings WHERE key=?','media:source:'+id);
    return ok();
  }
  // A decorative inbound belongs in the operator's timeline, but it must
  // neither supersede a quotation in flight nor claim the contact for a human.
  if(fresh&&!holiday&&p.fromMe===false&&media?.kind==='sticker'&&!media.caption?.trim()&&!text){
    const cid=c?.id||crypto.randomUUID();
    if(!c)await core.run('INSERT INTO conversations(id,name,phone,channel,status,updated) VALUES(?,?,?,?,?,?)',cid,String(p.chatName||p.senderName||phone).slice(0,100),phone,'whatsapp_web','human',Date.now());
    await core.addMessage(cid,'user',mediaBody(media),'received',id,undefined,{id:'whatsapp-social',name:''},undefined,media);
    archive();return ok();
  }
  if(daily){await routeDailyInbound({c,phone,alias,instance,epoch:Number(boundary?.epoch||0),moment,fresh,own,fromCustomer:p.fromMe===false,text,media,audio:media?.kind==='audio'&&!!attachment?.source,messageId:id,name:String(p.chatName||(!own?p.senderName:'')||phone),photo:String(p.senderPhoto||p.photo||''),archive,defer:waitUntil});return ok();}
  const [cfg,incident,manualPause]=await Promise.all([core.config(),productionIncident(),core.getSetting('ceci:manualPause')]);
  const canRun=!holiday&&fresh&&p.fromMe===false&&await activateCeciForInbound(cfg);
  const lastInteraction=c?await core.one("SELECT MAX(created) AS at FROM messages WHERE conversation_id=? AND deleted_at=0 AND role IN ('user','assistant','agent')",c.id):null;
  const unassigned=!!c&&!c.assigned&&!c.assigned_user_id&&!c.claimed_at;
  // A fault queue is not ownership. A recovered agent can resume only on a
  // new inbound event; operator actions and actual handoffs still win.
  const hold=await classifyCeciHold(c,Number(boundary?.epoch||0));
  const untouched=hold.kind==='untouched',recoverable=hold.kind==='context',technical=hold.kind==='technical';
  const audio=media?.kind==='audio'&&!!attachment?.source;
  const image=media?.kind==='image'&&!!attachment?.source;
  const supportAttachment=(media?.kind==='video'||media?.kind==='document')&&(c?.status==='bot'||!!media.caption);
  const opening=clearConversationOpening(text);
  const knownAt=technical?hold.knownAt:c?.status==='closed'?Math.max(Number(lastInteraction?.at||0),Number(c.updated||0)):unassigned&&(c?.status==='bot'||untouched)?Number(lastInteraction?.at||0):0;
  const historyComplete=!!boundary?.ready&&!Number(boundary.unclassified||0);
  const knownSession=!!c&&(c.status==='bot'&&unassigned||c.status==='closed'||technical&&hold.admitted||untouched&&Number(lastInteraction?.at||0)>=Number(boundary?.epoch||0));
  const openingRequired=(!historyComplete&&!knownSession&&!resetAt)||recoverable||technical&&!hold.admitted;
  const protectedByHistory=await protectedContact(instance,[phone,alias],c?.id,{resetAt,knownAt});
  const ambiguous=(!c&&continuationWithoutContext(text))||(openingRequired&&!audio&&!image&&!supportAttachment&&!opening);
  const protectedChat=protectedByHistory||ambiguous;
  // A historical delivery is context only. It must never supersede an active
  // reply, clear ownership or reopen a completed conversation.
  const late=!!c&&(!fresh||!!moment&&moment<Number(lastInteraction?.at||0)-60000);
  if(late){if(own&&moment&&moment<=now+60_000&&now-moment<24*60*60_000){const [lastReply,released]=await Promise.all([core.one("SELECT MAX(created) AS at FROM messages WHERE conversation_id=? AND deleted_at=0 AND role IN ('assistant','agent')",c!.id),core.getSetting('zapi:released:'+c!.id)]);if(moment>=Number(lastReply?.at||0)&&released?.epoch!==boundary?.epoch){await protectObservedHumanContact(instance,[phone,alias],moment);await core.run("UPDATE conversations SET status='human',claimed_at=MAX(claimed_at,?) WHERE id=? AND status='bot'",moment,c!.id);}}await core.addMessage(c!.id,'note','Mensagem anterior do WhatsApp ('+(own?'equipe':'cliente')+'): '+(media?mediaBody(media):text||'[Mídia]'),'saved',id,undefined,undefined,undefined,media);archive();return ok();}
  const eligible=canRun&&(audio||image||supportAttachment||!!text&&(!media||captionedSticker))&&!protectedChat;
  const holidayNewBot=!!holiday&&fresh&&p.fromMe===false&&(audio||!!text&&(!media||captionedSticker))&&!protectedChat;
  const isNew=!c;
  if(audio&&media&&openingRequired)media.openingGuard=true;
  if(!c){const cid=crypto.randomUUID();await core.run('INSERT INTO conversations(id,name,phone,channel,status,updated) VALUES(?,?,?,?,?,?)',cid,String(p.chatName||(!own?p.senderName:'')||phone).slice(0,100),phone,'whatsapp_web',eligible||holidayNewBot?'bot':'human',Date.now());c=await core.one('SELECT * FROM conversations WHERE id=?',cid);}
  const cid=String(c!.id);
  if(own){
   // External human replies are visible in the shared panel and take ownership.
   // The API's own sends are filtered above; missing fromApi is conservative.
   await core.run("UPDATE conversations SET status='human',claimed_at=MAX(claimed_at,?),archived_at=0 WHERE id=?",Date.now(),cid);
   await core.addMessage(cid,'agent',media?mediaBody(media):text||'[Mídia enviada pelo WhatsApp da loja.]','accepted',id,undefined,{id:'',name:'Equipe · WhatsApp'},undefined,media);archive();return ok();
  }
  if(holiday){
   // Notice is independent of AI credit/catalog health, but never changes
   // the owner/status of an existing conversation or replays old callbacks.
   await core.run('UPDATE conversations SET last_inbound=?,archived_at=0 WHERE id=?',Date.now(),cid);
   await core.addMessage(cid,'user',media?mediaBody(media):text||'[Mídia recebida.]','received',id,undefined,undefined,undefined,media);archive();
   if(isNew&&!holidayNewBot&&protectedChat)await core.addMessage(cid,'note','Conversa existente ou mensagem anterior à preparação do WhatsApp. Atendimento preservado para a equipe.','saved','zapi-human-'+cid+'-'+String(boundary?.epoch||0));
   if(isNew&&!holidayNewBot&&!protectedChat&&media&&!audio)await core.addMessage(cid,'note','Mídia recebida; necessário atendimento humano.','saved','zapi-human-'+cid+'-media');
   if(c!.status==='bot'){const inbound=await core.one('SELECT rowid AS seq FROM messages WHERE id=?',id);await markHolidayObserved(cid,Number(inbound?.seq||0));}
   const photo=String(p.senderPhoto||p.photo||'');try{const url=new URL(photo);if(url.protocol==='https:'&&/(^|\.)(whatsapp\.net|fbcdn\.net|z-api\.io)$/.test(url.hostname))await core.setting('chatAvatar:'+cid,{url:url.href,at:Date.now()});}catch{}
   if(fresh&&p.fromMe===false&&moment>=holiday.startsAt&&(text||attachment))waitUntil(sendHolidayNotice(holiday,cid,instance,[phone,alias],id));
   return ok();
  }
  const replied=c!.status==='human'&&!c!.assigned?!!await core.one("SELECT id FROM messages WHERE conversation_id=? AND role='agent' AND deleted_at=0 LIMIT 1",cid):false;
  const restart=eligible&&(untouched||technical||recoverable&&(opening||audio||image)||shouldRestartWithCeci(c! as {status:string;assigned:string;claimed_at:number},true,true,replied,cfg.sharedInbox,{lastInteraction:Number(lastInteraction?.at||c!.last_inbound||0),now:Date.now()}));
  await core.run('UPDATE conversations SET last_inbound=?,archived_at=0 WHERE id=?',Date.now(),cid);
  const restarted=restart?!!(await core.run("UPDATE conversations SET status='bot',assigned='',assigned_user_id='',claimed_at=0 WHERE id=? AND status=? AND assigned=? AND assigned_user_id=? AND claimed_at=? AND updated=?",cid,c!.status,c!.assigned,c!.assigned_user_id,Number(c!.claimed_at||0),Number(c!.updated||0))).meta.changes:false;
  if(!eligible)await core.run("UPDATE conversations SET status='human' WHERE id=? AND status IN ('bot','closed')",cid);
  await core.addMessage(cid,'user',media?mediaBody(media):text||'[Mídia recebida. Atendimento humano necessário.]','received',id,undefined,undefined,undefined,media);archive();
  if(restarted&&!untouched&&!technical)await core.beginCeciSession(cid,id);
  const photo=String(p.senderPhoto||p.photo||'');try{const url=new URL(photo);if(url.protocol==='https:'&&/(^|\.)(whatsapp\.net|fbcdn\.net|z-api\.io)$/.test(url.hostname))await core.setting('chatAvatar:'+cid,{url:url.href,at:Date.now()});}catch{}
  if(!eligible){
   const reason=protectedByHistory||!fresh?'Conversa existente ou mensagem anterior à preparação do WhatsApp. Atendimento preservado para a equipe.':ambiguous?'Contexto anterior não confirmado. A equipe mantém o atendimento até uma nova solicitação clara.':(media&&!audio&&!captionedSticker||!text&&!audio)?'Mídia recebida; necessário atendimento humano.':incident?'Encaminhamento para a equipe: '+incident.message:'';
   if(reason)await core.addMessage(cid,'note',reason,'saved',(ambiguous&&!protectedByHistory&&fresh?'zapi-context-':incident&&reason==='Encaminhamento para a equipe: '+incident.message&&c!.status==='bot'?'zapi-hold-':'zapi-human-')+cid+'-'+(incident&&reason==='Encaminhamento para a equipe: '+incident.message?'incident-'+incident.at:(media||!text)?'media':String(boundary?.epoch||0)));
   else if(c!.status==='bot'&&fresh&&p.fromMe===false&&!canRun)await core.addMessage(cid,'note','Atendimento automático temporariamente indisponível. A Ceci retomará em uma nova mensagem elegível quando estiver ativa.','saved','zapi-hold-'+cid+'-availability-'+id);
   else if(manualPause)await core.addMessage(cid,'note','A Ceci está pausada. Ative-a para responder às próximas mensagens ou assuma o atendimento.','saved','zapi-pause-'+cid);
  }else if((await core.one('SELECT status FROM conversations WHERE id=?',cid))?.status==='bot'){
   if(restarted&&technical)console.info('ceci_conversation_resumed_after_failure');
   // A scan may discover a previous owner during model generation. Recheck
   // this exact admission before any outbound send, including known LIDs.
   await core.setting('ceci:routeGuard:'+cid,{messageId:id,epoch:boundary!.epoch,phones:[phone,alias].filter(Boolean),knownAt});
   waitUntil(processCeci(cid));
  }
  return ok();
  }finally{await core.run("DELETE FROM settings WHERE key=? AND json_extract(value,'$.token')=?",lease,leaseToken);}
 }catch{console.warn('zapi_webhook_processing_failed');return new Response('Retry later',{status:500});}
}
