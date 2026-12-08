import * as core from './core';
import * as zapi from './zapi';
import {CECI_SESSION_IDLE_MS,openingGreeting} from './ceci-policy';
import {ceciDiagnostic} from '../ceci-diagnostics';
import {businessDay} from '../ceci-session-policy';
const boundaryKey='zapi:inboxBoundary';
export function messageMoment(value:unknown){const n=Number(value);return Number.isFinite(n)&&n>0?(n<1e12?n*1000:n):0;}
export function contactKey(value:unknown){const raw=String(value||'').replace(/@s\.whatsapp\.net$/,'');return /^\d{10,15}$/.test(raw)?raw:/^\d{8,25}@lid$/.test(raw)?'lid:'+raw.slice(0,-4):'';}
export async function inboxBoundary(instance:string){const saved=await core.getSetting(boundaryKey);return saved?.instance===instance?saved:null;}
export async function resetInboxBoundary(instance:string){await core.setting(boundaryKey,{instance,offline:true,ready:false});}
/** Local cutover is independent of remote chat pagination. A status poll cannot
 * move the cutover of an already connected session. Never open one offline. */
export async function ensureInboxBoundary(instance:string){
 const saved=await inboxBoundary(instance);if(saved&&!saved.offline&&Number(saved.epoch)>0)return saved;
 const connection=await zapi.connection();if(!connection?.connected||connection.instanceId!==instance)return null;
 const epoch=Date.now(),value={instance,epoch,page:1,pageSize:25,scanRevision:2,ready:false,unclassified:0};
 await core.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE json_extract(settings.value,'$.instance') IS NOT ? OR json_extract(settings.value,'$.offline')=1 OR COALESCE(CAST(json_extract(settings.value,'$.epoch') AS INTEGER),0)<=0",boundaryKey,JSON.stringify(value),instance);
 return inboxBoundary(instance);
}
const scanKey='zapi:inboxScan';
export async function inboxHistoryStatus(instance:string){
 const [boundary,scan]=await Promise.all([inboxBoundary(instance),core.getSetting(scanKey)]);
 const current=scan?.epoch===boundary?.epoch?scan:null;
 return {complete:!!boundary?.ready&&!Number(boundary?.unclassified||0),scanning:!!boundary&&!boundary.offline&&!boundary.ready,page:Number(boundary?.page||1),unclassified:Number(boundary?.unclassified||0),...(current?{diagnostic:current.code,at:current.at,nextAt:current.nextAt}: {})};
}
function scanFailureCode(error:unknown){
 const msg=error instanceof Error?error.message:'';
 if(msg==='INVALID_CHAT_LIST')return 'INVALID_CHAT_LIST';
 if(msg==='CHAT_PAGE_SIZE_IGNORED')return 'CHAT_PAGE_SIZE_IGNORED';
 if(/fora do tamanho/i.test(msg))return 'CHAT_RESPONSE_TOO_LARGE';
 if(/não respondeu/i.test(msg))return 'CHAT_REQUEST_TIMEOUT';
 const status=/solicitação \((\d{3})\)/.exec(msg)?.[1];if(status)return 'CHAT_HTTP_'+status;
 if(/limitou as solicitações/i.test(msg))return 'CHAT_HTTP_429';
 if(/recusou as credenciais/i.test(msg))return 'CHAT_AUTH';
 if(/resposta inválida|não confirmou a operação/i.test(msg))return 'CHAT_PROVIDER_RESPONSE';
 return 'CHAT_SCAN_FAILED';
}
/** History is best effort; no failure here is a production activation blocker. */
export async function prepareZapiInbox(instance:string){
 const now=Date.now(),lease='zapi:inboxPreparation',owner=crypto.randomUUID();
 let boundary=await ensureInboxBoundary(instance);if(!boundary||boundary.offline||boundary.ready)return;
 const prior=await core.getSetting(scanKey);if(prior?.epoch===boundary.epoch&&Number(prior.nextAt||0)>now)return;
 const lock=await core.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE COALESCE(CAST(json_extract(settings.value,'$.expires') AS INTEGER),0)<?",lease,JSON.stringify({owner,expires:now+45000}),now);
 if(!lock.meta.changes)return;
 try{
  boundary=await inboxBoundary(instance);if(!boundary||boundary.offline||boundary.ready)return;
  // Existing installs may be stuck with the old parser/page size; restart only
  // the scan cursor, retaining the confirmed connection epoch and known contacts.
  if(boundary.scanRevision!==2){const next={...boundary,scanRevision:2,page:1,pageSize:25,unclassified:0};const changed=await core.run("UPDATE settings SET value=? WHERE key=? AND json_extract(value,'$.epoch')=?",JSON.stringify(next),boundaryKey,boundary.epoch);if(!changed.meta.changes)return;boundary=next;}
  const size=Math.max(10,Math.min(25,Number(boundary.pageSize)||25));
  for(let count=0;count<4&&!boundary.ready&&Date.now()-now<8000;count++){
   const page=Number(boundary.page||1),result=await zapi.call('/chats?page='+page+'&pageSize='+size);
   const rows=Array.isArray(result)?result:Array.isArray(result?.chats)?result.chats:Array.isArray(result?.data)?result.data:null;
   if(!rows)throw new Error('INVALID_CHAT_LIST');if(rows.length>size)throw new Error('CHAT_PAGE_SIZE_IGNORED');
   const current=await inboxBoundary(instance);if(current?.offline||current?.epoch!==boundary.epoch)return;
   const statements:D1PreparedStatement[]=[];let unclassified=Number(boundary.unclassified||0);
   for(const row of rows){
    if(!row||typeof row!=='object'){unclassified++;continue;}
    const raw=String(row.phone??row.chatLid??row.id??''),phone=contactKey(raw),last=messageMoment(row.lastMessageTime);
    if(row.isGroup===true||row.isGroup==='true'||row.isNewsletter===true||/@(?:g\.us|broadcast|newsletter)$/.test(raw)||raw.endsWith('-broadcast'))continue;
    if(!phone){unclassified++;continue;}
    // Only activity observed BEFORE the connection is evidence of an old chat.
    // Do not let the newly arrived message itself create a protection flag.
    if(last&&last>=Number(boundary.epoch)||last&&last<now-CECI_SESSION_IDLE_MS)continue;
    statements.push(core.db().prepare("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE COALESCE(CAST(json_extract(settings.value,'$.at') AS INTEGER),0)<=?").bind('zapi:protected:'+instance+':'+phone,JSON.stringify({epoch:boundary.epoch,at:last||Number(boundary.epoch)}),last||Number(boundary.epoch)));
   }
   if(statements.length)await core.db().batch(statements);
   const next={...boundary,page:page+1,pageSize:size,ready:rows.length<size,unclassified};
   const changed=await core.run("UPDATE settings SET value=? WHERE key=? AND json_extract(value,'$.epoch')=?",JSON.stringify(next),boundaryKey,boundary.epoch);
   if(!changed.meta.changes)return;boundary=next;
   await core.setting(scanKey,{epoch:boundary.epoch,state:boundary.ready?'complete':'scanning',at:Date.now(),page:boundary.page,code:undefined,attempts:0,nextAt:0});
  }
 }catch(error){
  const current=await inboxBoundary(instance);if(!current||current.offline||current.epoch!==boundary?.epoch)return;
  const code=scanFailureCode(error),previous=await core.getSetting(scanKey),attempts=previous?.epoch===current.epoch&&previous?.page===current.page?Number(previous.attempts||0)+1:1;
  // Smaller pages help large Business chat metadata without changing the live cutoff.
  // Changing size requires a cursor reset or rows could be skipped/duplicated.
  if(Number(current.pageSize)>10&&['CHAT_RESPONSE_TOO_LARGE','CHAT_REQUEST_TIMEOUT','INVALID_CHAT_LIST'].includes(code))await core.run("UPDATE settings SET value=json_set(value,'$.page',1,'$.pageSize',10,'$.unclassified',0) WHERE key=? AND json_extract(value,'$.epoch')=?",boundaryKey,current.epoch);
  const at=Date.now(),nextAt=at+Math.min(300_000,15000*2**Math.min(attempts-1,5));
  await core.setting(scanKey,{epoch:current.epoch,state:'pending',at,page:current.page,code,attempts,nextAt});console.warn('zapi_inbox_scan_pending',code,'page',Number(current.page||1));
 }finally{await core.run("DELETE FROM settings WHERE key=? AND json_extract(value,'$.owner')=?",lease,owner);}
}
export async function scheduleInboxPreparation(instance:string,defer?:(task:Promise<void>)=>void){
 const [boundary,scan,lock]=await Promise.all([inboxBoundary(instance),core.getSetting(scanKey),core.getSetting('zapi:inboxPreparation')]);
 if(!boundary||boundary.offline||boundary.ready||scan?.epoch===boundary.epoch&&Number(scan.nextAt||0)>Date.now()||Number(lock?.expires||0)>Date.now())return;
 const task=prepareZapiInbox(instance).catch(()=>{console.warn('zapi_inbox_scan_storage_pending');});if(defer)defer(task);else await task;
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
/** A delayed outbound event is evidence of a human owner, even if history
 * pagination is unavailable. It is never a reason to send a message. */
export async function protectObservedHumanContact(instance:string,phones:string[],moment:number){
 if(!moment||Date.now()-moment>=CECI_SESSION_IDLE_MS)return;
 const boundary=await inboxBoundary(instance);if(!boundary||boundary.offline)return;
 for(const phone of new Set(phones.filter(Boolean)))await core.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE COALESCE(CAST(json_extract(settings.value,'$.at') AS INTEGER),0)<=?",'zapi:protected:'+instance+':'+phone,JSON.stringify({epoch:boundary.epoch,at:moment,source:'human'}),moment);
}
export async function protectedContact(instance:string,phones:string[],conversationId?:string,options?:{resetAt?:number;knownAt?:number;dailyDay?:string}){
 const boundary=await inboxBoundary(instance);if(!boundary||boundary.offline||!Number(boundary.epoch))return true;
 const resetAt=options?.resetAt??await contactResetAt(instance,phones);const knownAt=Number(options?.knownAt||0);
 const released=conversationId?await core.getSetting('zapi:released:'+conversationId):null;
 if(released?.epoch===boundary.epoch)return false;
 for(const phone of new Set(phones.filter(Boolean))){const saved=await core.getSetting('zapi:protected:'+instance+':'+phone);if(saved&&Number(saved.at||0)>Math.max(resetAt,knownAt)&&(options?.dailyDay?saved.source==='human'&&businessDay(Number(saved.at))===options.dailyDay:Date.now()-Number(saved.at||0)<CECI_SESSION_IDLE_MS))return true;}
 return false;
}
export async function releaseContact(conversationId:string){const instance=await zapi.instanceId(),boundary=await inboxBoundary(instance);if(boundary&&!boundary.offline&&Number(boundary.epoch))await core.setting('zapi:released:'+conversationId,{epoch:boundary.epoch});}

// Only failures known to occur before sending a response can be automatically
// resumed. A protected context, unsupported media or unconfirmed provider send
// must remain with the team. The exact existing note IDs also cover v102 data.
const resumableFailures=new Set(['CECI_MODEL_CREDITS','CECI_MODEL_QUOTA','CECI_MODEL_SPEND','CECI_MODEL_USAGE','CECI_MODEL_LIMIT','CECI_MODEL_AUTH','CECI_MODEL_ACCESS','CECI_MODEL_REQUEST','CECI_MODEL_UNAVAILABLE','CECI_MODEL_RATE_LIMIT','CECI_MODEL_TEMPORARY','CECI_MODEL_NETWORK','CECI_TIMEOUT','timeout','CECI_TOOL_LIMIT']);
const failureNotes=new Set([...resumableFailures].map(reason=>'Encaminhamento para a equipe: '+ceciDiagnostic(reason)));
type Hold={kind:'human'|'untouched'|'context'|'technical';admitted:boolean;knownAt:number};
const humanHold:Hold={kind:'human',admitted:false,knownAt:0};
/** Distinguish an automatic fault queue from a real human handoff. Always
 * retain the current ownership and respect explicit actions during the session. */
export async function classifyCeciHold(c:Record<string,any>|null,epoch:number):Promise<Hold>{
 if(!c||c.status!=='human'||c.assigned||c.assigned_user_id||Number(c.claimed_at||0))return humanHold;
 const id=String(c.id),[session,handback,retry,guard]=await Promise.all([core.getSetting('ceci:session:'+id),core.one("SELECT rowid AS seq FROM messages WHERE conversation_id=? AND role='note' AND body LIKE '% devolveu explicitamente o atendimento à Ceci.' ORDER BY rowid DESC LIMIT 1",id),core.getSetting('ceci:retry:'+id),core.getSetting('ceci:routeGuard:'+id)]);
 const first=Math.max(Number(session?.firstSeq||0),Number(handback?.seq||0)+1);
 const rows=await core.all("SELECT rowid AS seq,id,role,body FROM messages WHERE conversation_id=? AND rowid>=? AND role IN ('agent','assistant','note') ORDER BY rowid LIMIT 201",id,first);
 if(rows.length>200)return humanHold;
 let assistant=0,context=false,technical=false,technicalSeq=0,verifiedFailure=false,wasBot=false;
 for(const row of rows){
  if(row.role==='agent')return humanHold;
  if(row.role==='assistant'){if(!String(row.id).startsWith('holiday-notice-'))assistant=Number(row.seq);continue;}
  const noteId=String(row.id),body=String(row.body);
  if(noteId==='zapi-pause-'+id||noteId.startsWith('holiday-uncertain-'))continue;
  if(noteId.startsWith('zapi-context-'+id+'-')||noteId.startsWith('zapi-human-'+id+'-')&&body==='Conversa existente ou mensagem anterior à preparação do WhatsApp. Atendimento preservado para a equipe.'){context=true;continue;}
  const failurePrefix='ceci-failure-'+id+'-';
  if(noteId.startsWith(failurePrefix)&&failureNotes.has(body)){
   technical=true;technicalSeq=Number(row.seq);
   if(noteId===failurePrefix+Number(retry?.target)&&resumableFailures.has(String(retry?.reason))&&body==='Encaminhamento para a equipe: '+ceciDiagnostic(retry.reason))verifiedFailure=true;
   continue;
  }
  if(noteId.startsWith('zapi-hold-'+id+'-availability-')&&body==='Atendimento automático temporariamente indisponível. A Ceci retomará em uma nova mensagem elegível quando estiver ativa.'){technical=true;technicalSeq=Number(row.seq);wasBot=true;continue;}
  if(failureNotes.has(body)&&(noteId.startsWith('ceci-incident-'+id+'-')||noteId.startsWith('zapi-human-'+id+'-incident-')||noteId.startsWith('zapi-hold-'+id+'-incident-'))){technical=true;technicalSeq=Number(row.seq);if(noteId.startsWith('zapi-hold-'+id+'-incident-'))wasBot=true;continue;}
  return humanHold; // Includes commercial handoffs, operator actions and uncertain sends.
 }
 if(technical){
  if(assistant&&(!verifiedFailure&&!wasBot||assistant>=technicalSeq||verifiedFailure&&assistant>=Number(retry.target)))return humanHold;
  // A previously admitted customer turn can continue without a new greeting.
  // Do not use the newer customer timestamp to bypass historical protection.
  const failed=verifiedFailure?await core.one("SELECT id FROM messages WHERE conversation_id=? AND rowid=? AND role='user'",id,Number(retry.target)):null;
  const admitted=!context&&Number(guard?.epoch)===epoch&&!!guard?.messageId&&(wasBot||verifiedFailure&&failed?.id===guard.messageId);
  return {kind:'technical',admitted,knownAt:admitted?Number(guard.knownAt||0):0};
 }
 if(assistant)return humanHold;
 return {kind:context?'context':'untouched',admitted:false,knownAt:0};
}

/** Clearly context-dependent replies cannot start a new automated quote. */
export function continuationWithoutContext(text:string){
 const value=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[.!?,]+$/,'');
 return /^(?:ok+|sim|nao|beleza+a*|ta bom|certo|combinado|obrigad[oa]|por favor|vlw|valeu|fechado|perfeito|teste)(?:\s+(?:por favor|obrigad[oa]|valeu))?$/.test(value)||/^(?:manda|pode|quero|vou|consegue)\s+(?:entregar|separar|mandar|retirar|enviar|buscar)\b/.test(value)||/^(?:os dois|as duas|esse|essa|aquele|aquela|a primeira|o primeiro)\b/.test(value);
}

/** When history is unavailable, an explicit opening can start a contact, but
 * an isolated confirmation or reference to an existing order stays human. */
export function clearConversationOpening(text:string){
 if(openingGreeting([{role:'user',body:text}]))return true;
 const value=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9\s]/g,' ').replace(/\s+/g,' ').trim();
 if(!value||continuationWithoutContext(text)||/\b(?:aquele|aquela|essa|esse|isso|aquelas|aqueles|esses|essas|anterior|de novo|ja pedi|ja falei|ja enviei|os dois|as duas|conforme|separou|entregou|pagamento|pix|comprovante|garantia|troca|devolucao)\b/.test(value))return false;
 const need=/\b(?:quero|preciso|tem|teria|valor|preco|quanto|cotacao|orcamento|procurando|procuro|gostaria|busco|tela|frontal|display|bateria|dock|conector|tampa|flex|camera|alto falante|pecas?|acessorios?)\b/;
 const product=/\b(?:telas?|frontais|frontal|displays?|modulos?|baterias?|dock|conectores?|tampas?|flex|cameras?|alto falante|buzzer|campainha|pecas?|acessorios?|iphone|samsung|galaxy|motorola|moto|xiaomi|redmi|poco|realme|ipad)\b/;
 return need.test(value)&&(product.test(value)||/\b(?:cotacao|orcamento)\b/.test(value));
}
