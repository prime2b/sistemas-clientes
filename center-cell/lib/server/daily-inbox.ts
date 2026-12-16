import * as core from './core';
import * as zapi from './zapi';
import {supportTopic,wantsAttendant} from './ceci-support';
import {catalogFollowupLines} from './ceci-piece-list';
import {businessDay,nativeGreeting,NATIVE_GREETING,NATIVE_GREETING_AUTHOR,independentQuote,type SessionMode} from '../ceci-session-policy';
import {mediaBody,parseMedia,type ChatMedia} from '../chat-media';
import {activeHoliday} from './holiday';
import {protectedContact,protectObservedHumanContact} from './zapi-inbox';
import {productionIncident,verifyProductionModel} from './ceci-production-health';
import {ceciDiagnostic} from '../ceci-diagnostics';
type Row=Record<string,any>;
const policyKey='ceci:sessionPolicy';
export async function sessionPolicy():Promise<{mode:SessionMode;updatedAt:number}>{
 let saved=await core.getSetting(policyKey);if(!saved){await core.run('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)',policyKey,JSON.stringify({mode:'daily',updatedAt:Date.now()}));saved=await core.getSetting(policyKey);}
 return {mode:saved?.mode==='legacy'?'legacy':'daily',updatedAt:Number(saved?.updatedAt||0)};
}
export async function saveSessionPolicy(mode:SessionMode){await core.setting(policyKey,{mode,updatedAt:Date.now()});return sessionPolicy();}
const autoFilter="NOT (role='agent' AND (author_id=? OR (author_name='Equipe · WhatsApp' AND lower(trim(body))=lower(?))))";
const filterArgs=[NATIVE_GREETING_AUTHOR,NATIVE_GREETING];
const commercialFilter="id NOT LIKE 'holiday-notice-%' AND id NOT LIKE 'daily-fallback-%' AND "+autoFilter;
function trustedReceipt(row:Row|null){const m=parseMedia(row?.media_data);return !!m&&m.kind==='document'&&row?.status!=='sending'&&row?.status!=='unknown'&&(!!m.saleReceiptId||/^compra\d+\.pdf$/i.test(m.name)&&/obrigado pela prefer[eê]ncia.*recibo/i.test(m.caption||String(row?.body||'')));}
/** Daily ownership depends on actions of the current visit, not a rolling 24h
 * history marker. A real claim, reply or handoff within the visit still wins. */
export async function dailyDecision(c:Row|null,day:string,text:string,previousSession?:Row|null,photoQuote=false,queuedSupport=false):Promise<{newSession:boolean;human:boolean;reason:string;knownAt:number;lastAt:number;catalogSince?:number}>{
 if(!c)return {newSession:true,human:false,reason:'new_contact',knownAt:0,lastAt:0};
 const id=String(c.id),session=previousSession===undefined?await core.getSetting('ceci:session:'+id):previousSession;
 if(session?.day===day&&c.status==='bot'&&!c.assigned&&!c.assigned_user_id&&!Number(c.claimed_at||0))return {newSession:false,human:false,reason:'current_bot',knownAt:Number(session.knownAt||0),lastAt:Number(c.last_inbound||0)};
 const handback=await core.one("SELECT rowid AS seq FROM messages WHERE conversation_id=? AND role='note' AND body LIKE '% devolveu explicitamente o atendimento à Ceci.' ORDER BY rowid DESC LIMIT 1",id);
 const first=Math.max(Number(session?.firstSeq||0),Number(handback?.seq||0)+1);
 const [last,human,ownerNote,greeting]=await Promise.all([
  core.one(`SELECT rowid AS seq,created FROM messages WHERE conversation_id=? AND role IN ('user','agent','assistant') AND deleted_at=0 AND ${commercialFilter} ORDER BY created DESC,rowid DESC LIMIT 1`,id,...filterArgs),
  core.one(`SELECT rowid AS seq,created,body,media_data,status FROM messages WHERE conversation_id=? AND role='agent' AND rowid>=? AND ${autoFilter} ORDER BY created DESC,rowid DESC LIMIT 1`,id,first,...filterArgs),
  core.one("SELECT rowid AS seq,created,id,author_id,substr(body,1,100) AS heading FROM messages WHERE conversation_id=? AND rowid>=? AND role='note' AND (body LIKE 'Encaminhamento automático:%' OR body LIKE 'Encaminhamento manual:%' OR body LIKE '% assumiu o atendimento.' OR body LIKE '% transferiu o atendimento para %' OR body LIKE '% devolveu o atendimento à fila compartilhada.' OR body LIKE '% reabriu o atendimento.') ORDER BY created DESC,rowid DESC LIMIT 1",id,first),
  core.one("SELECT created FROM messages WHERE conversation_id=? AND role='agent' AND (author_id=? OR (author_name='Equipe · WhatsApp' AND lower(trim(body))=lower(?))) ORDER BY created DESC,rowid DESC LIMIT 1",id,...filterArgs)
 ]);
 const claimed=Number(c.claimed_at||0),lastAt=Number(last?.created||0),humanAt=Number(human?.created||0),noteAt=Number(ownerNote?.created||0);
 // v104 recorded the native greeting as a human claim. Only discard this
 // exact claim when no explicit assignment or other human action exists.
 const greetingClaim=!!greeting&&!c.assigned&&!c.assigned_user_id&&Math.abs(claimed-Number(greeting.created))<3000&&humanAt<claimed&&noteAt<claimed;
 const claimAt=greetingClaim?0:claimed;
 if(c.status==='closed')return {newSession:true,human:false,reason:'closed',knownAt:Math.max(humanAt,claimAt,lastAt),lastAt};
 if(c.status==='human'&&trustedReceipt(human)&&independentQuote(text)&&Math.max(claimAt,noteAt)<=humanAt)return {newSession:true,human:false,reason:'new_quote_after_receipt',knownAt:humanAt,lastAt};
 const currentOwner=c.status==='human'&&(businessDay(claimAt)===day||businessDay(humanAt)===day||businessDay(noteAt)===day);
 // A sales queue is available to the team, but an unclaimed catalog-only
 // handoff is not a human reply. Recognize v110 notes only with their own card.
 if(currentOwner&&session?.day===day&&businessDay(noteAt)===day&&!claimAt&&!c.assigned&&!c.assigned_user_id&&
    businessDay(humanAt)!==day&&ownerNote&&(catalogFollowupLines(text)||photoQuote||queuedSupport)){
  const nid=String(ownerNote.id),prefix='ceci-'+id+'-',suffix='-handoff';
  const serverNote=nid.startsWith(prefix)&&nid.endsWith(suffix)&&/^\d+$/.test(nid.slice(prefix.length,-suffix.length));
  const named=String(ownerNote.heading).split('\n')[0]==='Encaminhamento automático: Produtos listados · aguardando atendente';
  if(serverNote&&(ownerNote.author_id==='ceci-catalog-queue'||named&&await core.one("SELECT 1 AS ok FROM messages WHERE conversation_id=? AND id=? AND role='assistant' AND deleted_at=0 AND CASE WHEN json_valid(card_data) THEN json_extract(card_data,'$.type') END='catalog'",id,nid.slice(0,-suffix.length)))){
   return {newSession:false,human:false,reason:'catalog_followup',knownAt:Number(session.knownAt||0),lastAt,catalogSince:Number(ownerNote.seq)};
  }
 }
 if(currentOwner)return {newSession:false,human:true,reason:'current_human',knownAt:0,lastAt};
 const priorDay=String(session?.day||businessDay(Number(session?.at||lastAt)));
 if(priorDay!==day)return {newSession:true,human:false,reason:'new_calendar_day',knownAt:Math.max(humanAt,claimAt,noteAt,greetingClaim?claimed:0),lastAt};
 if(c.status==='bot'&&!c.assigned&&!c.assigned_user_id)return {newSession:false,human:false,reason:'current_bot',knownAt:Number(session?.knownAt||0),lastAt};
 // No ownership in this day. A technical queue or stale attribution is not
 // a human handoff. Preserve current-day context if it was admitted by Ceci.
 if(c.status==='human'&&session?.day===day&&!c.assigned&&!c.assigned_user_id&&!claimAt)return {newSession:false,human:false,reason:'technical_resume',knownAt:Number(session?.knownAt||0),lastAt};
 return {newSession:true,human:false,reason:greetingClaim?'native_greeting':'unowned_visit',knownAt:Math.max(humanAt,claimAt,noteAt,greetingClaim?claimed:0),lastAt};
}
async function rememberAvatar(id:string,photo:string){try{const url=new URL(photo);if(url.protocol==='https:'&&/(^|\.)(whatsapp\.net|fbcdn\.net|z-api\.io)$/.test(url.hostname))await core.setting('chatAvatar:'+id,{url:url.href,at:Date.now()});}catch{}}
async function createConversation(input:{phone:string;name:string;status:string}){const id=crypto.randomUUID();await core.run('INSERT INTO conversations(id,name,phone,channel,status,updated) VALUES(?,?,?,?,?,?)',id,input.name.slice(0,100),input.phone,'whatsapp_web',input.status,Date.now());return (await core.one('SELECT * FROM conversations WHERE id=?',id))!;}
const technicalText='Recebi sua mensagem. No momento não consegui concluir o atendimento. Vou encaminhar sua solicitação para a equipe continuar com você.';
const mediaText='Recebi seu arquivo. Vou encaminhar para a equipe continuar o atendimento com você.';
/** A confirmed pre-send failure may produce one fixed message in this session.
 * An unconfirmed send is never repeated. Always check the operator still has not assumed. */
export async function sendDailyFallback(id:string,target:number,reason:string){
 if((await sessionPolicy()).mode!=='daily'||await activeHoliday()||await core.getSetting('ceci:manualPause')||!(await zapi.connection())?.connected)return;
 const session=await core.getSetting('ceci:session:'+id),key='ceci:dailyFallback:'+id+':'+(session?.firstSeq||businessDay(Date.now())),token=crypto.randomUUID();
 const eligible=async()=>{const c=await core.one('SELECT * FROM conversations WHERE id=?',id);if(!c||c.status!=='human'||c.assigned||c.assigned_user_id||Number(c.claimed_at||0)||Number((await core.latestCeciInbound(id))?.seq||0)!==target)return null;if(await core.one("SELECT id FROM messages WHERE conversation_id=? AND rowid>? AND role IN ('agent','assistant') AND deleted_at=0 AND author_id!=? LIMIT 1",id,target,NATIVE_GREETING_AUTHOR))return null;return c;};
 if(!await eligible())return;
 const claimed=await core.run('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)',key,JSON.stringify({token,state:'sending',at:Date.now()}));if(!claimed.meta.changes)return;
 const c=await eligible();if(!c||await activeHoliday()||(await sessionPolicy()).mode!=='daily'||await core.getSetting('ceci:manualPause')){await core.run("DELETE FROM settings WHERE key=? AND json_extract(value,'$.token')=?",key,token);return;}
 const body=reason==='CECI_DAILY_MEDIA'?mediaText:technicalText;
 try{const providerId=await zapi.send(c.phone,body);await core.addMessage(id,'assistant',body,'accepted','daily-fallback-'+token,undefined,{id:'',name:'Ceci'},providerId);await core.setting(key,{token,state:'sent',at:Date.now()});console.info('ceci_daily_fallback_sent');}
 catch{await core.setting(key,{token,state:'uncertain',at:Date.now()});await core.addMessage(id,'note','Envio do aviso de indisponibilidade não confirmado. Confira o WhatsApp antes de responder.','saved','daily-uncertain-'+token);console.warn('ceci_daily_fallback_unconfirmed');}
}
async function holdUnavailable(id:string,target:number,reason:string,notice=true){
 const row=await core.one('SELECT * FROM conversations WHERE id=?',id);if(!row||row.status!=='bot'||row.assigned||row.assigned_user_id||Number(row.claimed_at||0)||Number((await core.latestCeciInbound(id))?.seq||0)!==target)return;
 const moved=await core.run("UPDATE conversations SET status='human',updated=? WHERE id=? AND status='bot' AND assigned='' AND assigned_user_id='' AND claimed_at=0 AND updated=?",Date.now(),id,Number(row.updated));if(!moved.meta.changes)return;
 await core.setting('ceci:retry:'+id,{target,reason,at:Date.now(),attempts:1});
 await core.addMessage(id,'note','Encaminhamento para a equipe: '+(reason==='CECI_DAILY_MEDIA'?'Arquivo recebido, exige atendimento humano.':ceciDiagnostic(reason)),'saved','daily-hold-'+id+'-'+target);
 await core.setting('check:ceciReply',{state:'retryable',reason,at:Date.now()});
 if(notice)await sendDailyFallback(id,target,reason);
}
/** One small real-model recovery probe every five minutes at most, triggered
 * only by new, admitted customer messages. No replay, no model change. */
async function tryRecoverModel(){
 const incident=await productionIncident();if(!incident)return false;
 const now=Date.now();if(now-incident.at<60_000)return false;
 const lock=await core.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE COALESCE(CAST(json_extract(settings.value,'$.nextAt') AS INTEGER),0)<=?",'ceci:dailyRecoveryProbe',JSON.stringify({at:now,nextAt:now+300_000}),now);
 if(!lock.meta.changes)return false;
 const cfg=await core.config();const result=await verifyProductionModel(cfg,{timeoutMs:6000});if(result.ok)console.info('ceci_daily_recovery_confirmed');return true;
}
async function runDaily(id:string,expected:number,unsupported:boolean){
 if(await activeHoliday()||await core.getSetting('ceci:manualPause'))return;
 if((await sessionPolicy()).mode!=='daily')return;
 const latest=await core.latestCeciInbound(id);if(Number(latest?.seq)!==expected)return;
 const c=await core.one('SELECT * FROM conversations WHERE id=?',id);if(c?.status!=='bot'||c.assigned||c.assigned_user_id||Number(c.claimed_at||0))return;
 if(unsupported){await holdUnavailable(id,expected,'CECI_DAILY_MEDIA');return;}
 const probed=await tryRecoverModel();const {activateCeciForInbound,processCeci}=await import('./ceci-inbound');
 if(await activeHoliday()||(await sessionPolicy()).mode!=='daily'||await core.getSetting('ceci:manualPause'))return;
 if(Number((await core.latestCeciInbound(id))?.seq)!==expected)return;
 if(!await activateCeciForInbound(await core.config())){const incident=await productionIncident();await holdUnavailable(id,expected,incident?.reason||'CECI_DAILY_UNAVAILABLE');return;}
 await processCeci(id,probed?{budgetMs:19000}:undefined);
}
export async function routeDailyInbound(input:{c:Row|null;phone:string;alias:string;instance:string;epoch:number;moment:number;fresh:boolean;own:boolean;fromCustomer:boolean;text:string;media?:ChatMedia;audio:boolean;messageId:string;name:string;photo:string;archive:()=>void;defer:(p:Promise<any>)=>void}){
 const {phone,alias,instance,epoch,moment,fresh,own,fromCustomer,text,media,audio,messageId,name,photo,archive,defer}=input;let c=input.c;
 const day=businessDay(Math.min(moment||Date.now(),Date.now())),greeting=own&&!media&&nativeGreeting(text);
 const previousSession=c?await core.getSetting('ceci:session:'+c.id):null;
 const olderSession=!!previousSession?.day&&(day<previousSession.day||day===previousSession.day&&moment<Number(previousSession.at||0)-60000);
 const beforeSession=!!previousSession?.day&&own&&moment<Number(previousSession.at||0)-3000;
 if(!fresh||olderSession||beforeSession||(!own&&!fromCustomer)){
  if(!c)c=await createConversation({phone,name,status:'human'});
  // A genuinely new manual send delayed by the provider may still supersede a
  // bot turn, but earlier-day activity or the store greeting never takes over.
  if(own&&!greeting&&!olderSession&&!beforeSession&&moment&&businessDay(moment)===businessDay(Date.now())&&moment<=Date.now()+60000){const last=await core.one("SELECT MAX(created) AS at FROM messages WHERE conversation_id=? AND role IN ('assistant','agent') AND deleted_at=0",c.id);if(moment>=Number(last?.at||0)){await protectObservedHumanContact(instance,[phone,alias],moment);await core.run("UPDATE conversations SET status='human',claimed_at=MAX(claimed_at,?) WHERE id=? AND status='bot'",moment,c.id);}}
  await core.addMessage(c.id,'note','Mensagem anterior do WhatsApp ('+(own?'equipe':'cliente')+'): '+(media?mediaBody(media):text||'[Mídia]'),'saved',messageId,undefined,undefined,undefined,media);archive();return;
 }
 if(own){
  // A device reply belongs to the day it was sent. Delivery on the following
  // day must not reopen an archive or make yesterday's operator today's owner.
  const now=Date.now(),sentAt=Math.min(moment,now);
  if(!c)c=await createConversation({phone,name,status:greeting?'bot':'human'});
  if(!greeting){
   await protectObservedHumanContact(instance,[phone,alias],sentAt);
   if(businessDay(sentAt)===businessDay(now))await core.run("UPDATE conversations SET status='human',claimed_at=MAX(claimed_at,?),archived_at=0 WHERE id=?",sentAt,c.id);
  }
  await core.addMessage(c.id,'agent',media?mediaBody(media):text||'[Mídia enviada pelo WhatsApp da loja.]','accepted',messageId,undefined,greeting?{id:NATIVE_GREETING_AUTHOR,name:'WhatsApp · Saudação automática'}:{id:'',name:'Equipe · WhatsApp'},undefined,media,sentAt);
  archive();return;
 }
 const photoQuote=media?.kind==='image'&&media.state!=='unavailable'&&/^(?:quanto (?:custa|fica)(?: (?:essa|esse|esta|este)(?: peça| produto| modelo)?)?|qual (?:é )?o (?:valor|preço)(?: (?:dessa|desse) (?:peça|produto))?|cotação|orçamento|valor|preço)[.!? ]*$/iu.test(media.caption.trim());
 const expressed=media?.caption||text;
 const buying=/\b(?:vou (?:pagar|levar|comprar)|fico com|pode separar|prefiro (?:pix|cart[aã]o|retirar)|pago no pix|confirmo a compra|fecha o pedido)\b/i.test(expressed);
 const queuedSupport=wantsAttendant(expressed)||(!buying&&!!supportTopic(expressed))||media?.kind==='video'||media?.kind==='document';
 let [decision,paused]=await Promise.all([dailyDecision(c,day,text,previousSession,photoQuote,queuedSupport),core.getSetting('ceci:manualPause')]);
 // History-list markers alone never block a genuine new daily visit; actual
 // human sends observed today still do, except a verified completed sale.
 const protectedHuman=await protectedContact(instance,[phone,alias],c?.id,{knownAt:decision.knownAt,dailyDay:day});
 const prior=c,admit=!paused&&!decision.human&&!protectedHuman;
 if(!c)c=await createConversation({phone,name,status:admit?'bot':'human'});
 const id=String(c.id);let accepted=admit;
 if(prior&&admit&&(decision.newSession||c.status!=='bot'||c.assigned||c.assigned_user_id||Number(c.claimed_at||0))){const changed=await core.run("UPDATE conversations SET status='bot',assigned='',assigned_user_id='',claimed_at=0 WHERE id=? AND status=? AND assigned=? AND assigned_user_id=? AND claimed_at=? AND updated=?",id,c.status,c.assigned,c.assigned_user_id,Number(c.claimed_at||0),Number(c.updated||0));accepted=!!changed.meta.changes;}
 if(protectedHuman&&!decision.human)await core.run("UPDATE conversations SET status='human' WHERE id=? AND status='bot'",id);
 await core.run('UPDATE conversations SET last_inbound=?,archived_at=0 WHERE id=?',Date.now(),id);
 await core.addMessage(id,'user',media?mediaBody(media):text||'[Mídia recebida.]','received',messageId,undefined,undefined,undefined,media);archive();await rememberAvatar(id,photo);
 const inbound=await core.one('SELECT m.rowid AS seq,c.id,c.status,c.assigned,c.assigned_user_id,c.claimed_at,c.updated,c.last_inbound FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE m.id=?',messageId),seq=Number(inbound?.seq||0);
 if(paused){await core.addMessage(id,'note','A Ceci está pausada. Ative-a para responder às próximas mensagens ou assuma o atendimento.','saved','zapi-pause-'+id);return;}
 // The previous worker may have committed the catalog handoff between our
 // snapshot and this insert. Re-evaluate only that case, never a manual claim.
 if(admit&&(prior?.status==='bot'||!accepted&&decision.catalogSince)){
  const live=inbound;
  if(live?.status==='bot'&&!live.assigned&&!live.assigned_user_id&&!Number(live.claimed_at||0))accepted=true;
  if(live?.status==='human'&&!live.assigned&&!live.assigned_user_id&&!Number(live.claimed_at||0)){
   const again=await dailyDecision(live,day,text,previousSession,photoQuote,queuedSupport);
   if(again.reason==='catalog_followup'){
    const move=await core.run("UPDATE conversations SET status='bot' WHERE id=? AND status='human' AND assigned='' AND assigned_user_id='' AND claimed_at=0 AND updated=?",id,live.updated);
    accepted=!!move.meta.changes;decision=again;
   }else accepted=false;
  }
 }
 if(!accepted)return;
 if(decision.newSession||!prior){await core.beginCeciSession(id,messageId,day,decision.knownAt);await core.run('DELETE FROM settings WHERE key=?','zapi:released:'+id);}
 else{const session=await core.getSetting('ceci:session:'+id);if(session&&!session.day)await core.setting('ceci:session:'+id,{...session,day,knownAt:decision.knownAt});else if(!session)await core.setting('ceci:session:'+id,{firstSeq:Number((await core.one("SELECT MIN(rowid) AS seq FROM messages WHERE conversation_id=? AND role='user'",id))?.seq||seq),at:Date.now(),day,knownAt:decision.knownAt});}
 if(decision.catalogSince)await core.run("UPDATE settings SET value=json_set(value,'$.catalogSince',?) WHERE key=? AND json_extract(value,'$.day')=? AND COALESCE(json_extract(value,'$.catalogSince'),0)<?",decision.catalogSince,'ceci:session:'+id,day,decision.catalogSince);
 await core.setting('ceci:routeGuard:'+id,{messageId,epoch,phones:[phone,alias].filter(Boolean),knownAt:decision.knownAt,dailyDay:day});
 if(decision.newSession)console.info('ceci_daily_session_started',decision.reason);
 const handledMedia=media?.kind==='image'||media?.kind==='video'||media?.kind==='document';
 defer(runDaily(id,seq,!audio&&!handledMedia&&(media?!(media.kind==='sticker'&&media.caption):!text)).catch(()=>console.warn('ceci_daily_dispatch_failed')));
}
