import {discoverCatalogNames} from '../erp/catalog-discovery';
import {planPieces,catalogFollowupLines,resolvePieces,exactLineMatch,indexHints,purchaseText,pieceLabel,askMissing} from './ceci-piece-list';
import {openingGreeting,CECI_ACTIVATION_POLICY,CECI_ACTIVATION_POLICY_KEY} from './ceci-policy';
import {selectAttendantIndex} from '../attendant-routing';
import {automaticEvidence} from './playground-evidence';
import {initialProductQueries} from './ceci-search';
import {adoptCeciModel,CECI_DEFAULT_MODEL,CECI_MODEL_REVISION} from './ceci-model-update';
import {requestCeciModel} from './ceci-model-client';
import {catalogSearchTerms,catalogMatcher,initialCatalogQuery,commercialProfileEvidence} from './ceci-catalog';
import { env } from 'cloudflare:workers';
import { MercadoPhone, ErpError, normalizePhone } from '../erp/mercadophone';
import { centerCellPolicy, prepareQuote, productForQuote, type CustomerProfile } from '../erp/quote';
import {minimumMatchedGroups, productSearchPlan, productSearchScore, sqlLike} from '../erp/product-search';
import {runCeciAgent,type AgentResult,type AgentCheckpoint} from './ceci-engine';
import {confirmsPurchase} from '../ceci-purchase';
import {compactAgentHistory} from '../playground-economy';
import {ensureTestPolicy,requestTestModel} from './playground-meter';
import {readCeciMemory,mergeProducts} from './ceci-memory';
import {productMessage,catalogMessages,quoteMessage,parseChatCard,type ChatCardData,type CatalogItem} from '../chat-cards';
import {recordAddedProduct} from './catalog';
import {parseMedia,type ChatMedia} from '../chat-media';
export const runtime = env as unknown as Record<string,string> & {DB:D1Database};
export const db=()=>runtime.DB;
export const all=async(sql:string,...args:unknown[]) => (await db().prepare(sql).bind(...args).all()).results as Record<string,any>[];
export const one=async(sql:string,...args:unknown[]) => await db().prepare(sql).bind(...args).first() as Record<string,any>|null;
export const run=async(sql:string,...args:unknown[])=>db().prepare(sql).bind(...args).run();
export const defaults={name:'Ceci',greeting:'Oi! Sou a Ceci, assistente da CenterCell. O que você está procurando hoje?',instructions:'Entenda rápido, consulte com precisão e resolva sem enrolação. Seja simpática, natural, tecnicamente competente e direta. Faça uma pergunta por vez, use humor leve somente quando apropriado e nunca sacrifique precisão para manter a conversa fluida.',handoff:'Certo, vou passar seu atendimento para uma pessoa da equipe continuar com você. Já deixei todo o contexto organizado para você não precisar repetir nada.',enabled:false,flowMode:'catalog_handoff' as 'catalog_handoff'|'quote',sharedInbox:true,handoffAssignment:'manual' as 'manual'|'automatic',catalogPricing:'lojista' as 'lojista'|'identified',model:CECI_DEFAULT_MODEL,whatsappMode:'web' as const,phoneId:'',graphVersion:'v23.0',team:['Atendente 1','Atendente 2','Atendente 3'],hours:'Segunda a sexta, 08h às 18h — confirmar com a equipe'};
const PERSONA_REVISION='ceci-2';
function normalizeTeam(value:unknown){
  const names=Array.isArray(value)?value.map(item=>String(item||'').trim().slice(0,60)).filter(Boolean).slice(0,3):[];
  if(names.length===1&&names[0].toLocaleLowerCase('pt-BR')==='comercial')names.length=0;
  for(let slot=1;names.length<3;slot++){
    const fallback=`Atendente ${slot}`;
    if(!names.some(name=>name.toLocaleLowerCase('pt-BR')===fallback.toLocaleLowerCase('pt-BR')))names.push(fallback);
  }
  return names;
}
export async function config(){
  const settings=await all('SELECT key,value FROM settings WHERE key IN (?,?,?)','config','personaRevision',CECI_MODEL_REVISION);
  let row=settings.find(r=>r.key==='config');
  if(!settings.some(r=>r.key===CECI_MODEL_REVISION)){
    await adoptCeciModel(db());
    row=(await one('SELECT value FROM settings WHERE key=?','config'))??undefined;
  }
  const stored=row?JSON.parse(row.value):{};
  const revision=settings.find(r=>r.key==='personaRevision');
  if(revision?.value!==JSON.stringify(PERSONA_REVISION)){
    // A persona revision may add defaults, but must never replace admin edits.
    const next={...defaults,...stored,team:normalizeTeam(stored.team)};
    await db().batch([
      db().prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('config',JSON.stringify(next)),
      db().prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('personaRevision',JSON.stringify(PERSONA_REVISION))
    ]);
    return next;
  }
  return {...defaults,...stored,team:normalizeTeam(stored.team)};
}
export async function setting(key:string,value:unknown){await run('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',key,JSON.stringify(value));}
export async function getSetting(key:string){const r=await one('SELECT value FROM settings WHERE key=?',key);return r?JSON.parse(r.value):null;}
export async function saveConfig(value:Record<string,unknown>,intent?:{paused:boolean;instanceId:string}){
  const previous=await config();
  const next={...value,team:normalizeTeam(value.team)};
  const oldTeam=previous.team as string[],newTeam=next.team as string[];
  const remap=db().prepare("UPDATE conversations SET assigned=CASE assigned WHEN ? THEN ? WHEN ? THEN ? WHEN ? THEN ? ELSE assigned END WHERE status!='closed' AND assigned IN (?,?,?)")
    .bind(oldTeam[0],newTeam[0],oldTeam[1],newTeam[1],oldTeam[2],newTeam[2],...oldTeam);
  const statements=[remap,db().prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('config',JSON.stringify(next))];
  if(intent){const at=Date.now();for(const [key,value] of [['ceci:manualPause',intent.paused],[CECI_ACTIVATION_POLICY_KEY,{revision:CECI_ACTIVATION_POLICY,source:'operator',at}],['zapi:startOnConnect',{instanceId:intent.instanceId,pending:false,at}]] as const)statements.push(db().prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(key,JSON.stringify(value)));}
  await db().batch(statements);
}
export async function routeToAttendant(id:string,teamValue:unknown){
  const team=normalizeTeam(teamValue);
  const available=await all("SELECT slot,id FROM app_users WHERE role='attendant' AND active=1 AND presence='available' AND slot BETWEEN 1 AND 3");
  const eligible=new Set(available.map(item=>Number(item.slot)-1));
  if(!eligible.size){
    await run("UPDATE conversations SET status='human',assigned='',assigned_user_id='',claimed_at=0,updated=? WHERE id=?",Date.now(),id);
    return 'a equipe';
  }
  const placeholders=team.map(()=>'?').join(',');
  const rows=await all(`SELECT assigned,COUNT(*) AS total FROM conversations WHERE status='human' AND channel!='test' AND assigned IN (${placeholders}) GROUP BY assigned`,...team);
  const load=new Map(rows.map(row=>[String(row.assigned),Number(row.total||0)]));
  const cursor=Number((await getSetting('attendantRouting'))?.index??-1);
  const index=selectAttendantIndex(team,[...eligible],Object.fromEntries(load),cursor)!;
  const chosen={index,name:team[index]};
  await run("UPDATE conversations SET status='human',assigned=?,assigned_user_id=?,claimed_at=?,updated=? WHERE id=?",chosen.name,String(available.find(p=>Number(p.slot)-1===index)?.id||''),Date.now(),Date.now(),id);
  await setting('attendantRouting',{index:chosen.index,at:Date.now()});
  return chosen.name;
}
async function cryptKey(){if(!runtime.CONFIG_ENCRYPTION_KEY)throw new Error('Proteção de credenciais indisponível.');return crypto.subtle.importKey('raw',Uint8Array.from(atob(runtime.CONFIG_ENCRYPTION_KEY),c=>c.charCodeAt(0)),{name:'AES-GCM'},false,['encrypt','decrypt']);}
export async function saveSecret(key:string,value:string){const iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},await cryptKey(),new TextEncoder().encode(value));await setting('secret:'+key,{iv:btoa(String.fromCharCode(...iv)),data:btoa(String.fromCharCode(...new Uint8Array(data)))});}
export async function secret(key:string){const row=await getSetting('secret:'+key);if(!row)return runtime[key]||'';const result=await crypto.subtle.decrypt({name:'AES-GCM',iv:Uint8Array.from(atob(row.iv),c=>c.charCodeAt(0))},await cryptKey(),Uint8Array.from(atob(row.data),c=>c.charCodeAt(0)));return new TextDecoder().decode(result);}
export async function erp(options?:{signal?:AbortSignal;timeoutMs?:number}){
 const request:typeof fetch=options?(input,init)=>fetch(input,{...init,signal:AbortSignal.any([...(init?.signal?[init.signal]:[]),...(options.signal?[options.signal]:[]),AbortSignal.timeout(options.timeoutMs||30000)])}):fetch;
 const client=new MercadoPhone(await secret('MERCADOPHONE_API_KEY'),request);await client.connect();return client;
}
export {normalize} from '../erp/catalog-sync';
export async function searchProducts(query:string,profile:CustomerProfile,category='',offset=0){
  const plan=productSearchPlan(query);
  let rows:Record<string,unknown>[]=[];
  let total=0;
  if(!plan.groups.length){
    const where=category?'category = ?':'1=1';
    const args=category?[category]:[];
    rows=await all(`SELECT * FROM products WHERE ${where} ORDER BY name LIMIT 40 OFFSET ?`,...args,offset);
    total=Number((await one(`SELECT COUNT(*) AS count FROM products WHERE ${where}`,...args))?.count||0);
  }else{
    const categorySql=category?' AND category = ?':'';
    const strictSql=plan.groups.map(group=>'('+group.map(()=> 'search LIKE ?').join(' OR ')+')').join(' AND ');
    const strictArgs=plan.groups.flatMap(group=>group.map(sqlLike));
    rows=await all(`SELECT * FROM products WHERE ${strictSql}${categorySql} LIMIT 240`,...strictArgs,...(category?[category]:[]));
    if(!rows.length){
      const aliases=[...new Set(plan.groups.flat())].slice(0,40);
      const relaxedSql='('+aliases.map(()=> 'search LIKE ?').join(' OR ')+')'+categorySql;
      rows=await all(`SELECT * FROM products WHERE ${relaxedSql} LIMIT 300`,...aliases.map(sqlLike),...(category?[category]:[]));
    }
    const minimum=minimumMatchedGroups(plan);
    const ranked=rows.map(row=>({row,rank:productSearchScore(String(row.name||''),String(row.category||''),plan)}))
      .filter(item=>item.rank.matchedGroups>=minimum)
      .sort((a,b)=>b.rank.score-a.rank.score||String(a.row.name).localeCompare(String(b.row.name),'pt-BR'));
    total=ranked.length;
    rows=ranked.slice(offset,offset+40).map(item=>item.row);
  }
  return {total,items:rows.map(row=>{try{return {...productForQuote(JSON.parse(String(row.data)),centerCellPolicy(profile)),category:row.category,synced:row.synced};}catch{return {id:row.id,name:row.name,category:row.category,stock:JSON.parse(String(row.data)).quantidade,priceCents:null,canQuote:false,review:true,synced:row.synced};}})};
}
/** Exhaustive discovery in the synchronized index. Every price/stock is read separately from the live ERP. */
async function catalogCandidates(query:string,allowGeneric=false){
  const groups=catalogSearchTerms(query,allowGeneric),matches=catalogMatcher(query,allowGeneric);
  const clauses=groups.map(group=>'('+group.map(()=>'search LIKE ?').join(' OR ')+')').join(' AND ');
  const rows=await all(`SELECT id,name FROM products WHERE ${clauses} ORDER BY name,id`,...groups.flatMap(group=>group.map(sqlLike)));
  return rows.filter(row=>matches(String(row.name))).map(row=>({id:Number(row.id),name:String(row.name)}));
}
export async function quote(items:{productId:number,quantity:number}[],profile:CustomerProfile,name:string,conversationId=''){const draft=await prepareQuote(await erp(),items,centerCellPolicy(profile));const id=crypto.randomUUID();await run('INSERT INTO quotes (id,name,profile,conversation_id,data,total,created) VALUES (?,?,?,?,?,?,?)',id,name,profile,conversationId,JSON.stringify(draft),draft.totalCents,Date.now());for(const line of draft.lines)await recordAddedProduct(db(),line.productId).catch(()=>{});return {id,...draft};}
/** Read-only catalog consultation for the simulated human side; never creates an ERP order. */
export async function consultCatalog(query:string){
 const matches=catalogMatcher(query),candidates=await catalogCandidates(query),client=await erp();let checkedAt=Date.now();const items:import('../chat-cards').CatalogItem[]=[];
 for(const candidate of candidates){try{const found=await client.product(candidate.id);if(!found||found.item.id!==candidate.id||!Number.isFinite(found.checkedAt)||Date.now()-found.checkedAt>60_000||found.checkedAt>Date.now())throw new Error('PRODUCT_NOT_FOUND');const p=productForQuote(found.item,centerCellPolicy('lojista'));if(!matches(p.name))throw new Error('PRODUCT_NO_LONGER_MATCHES');checkedAt=Math.min(checkedAt,found.checkedAt);items.push({productId:p.id,name:p.name,unitCents:p.priceCents,stock:p.stock,status:p.canQuote?'available':p.stock===0?'unavailable':'unconfirmed'});}catch{items.push({productId:candidate.id,name:candidate.name,unitCents:null,stock:null,status:'unconfirmed'});}}
 return {items,total:items.length,checkedAt};
}
export async function reviseQuote(id:string,items:{productId:number,quantity:number}[],profile:CustomerProfile,name:string){
  const existing=await one("SELECT id FROM quotes WHERE id=? AND deleted_at=0 AND superseded_by=''",id);
  if(!existing)throw new Error('QUOTE_NOT_FOUND');
  const draft=await prepareQuote(await erp(),items,centerCellPolicy(profile));
  const nextId=crypto.randomUUID();
  const results=await db().batch([
    db().prepare("UPDATE quotes SET superseded_by=? WHERE id=? AND deleted_at=0 AND superseded_by=''").bind(nextId,id),
    db().prepare('INSERT INTO quotes (id,name,profile,conversation_id,data,total,created) SELECT ?,?,?,conversation_id,?,?,? FROM quotes WHERE id=? AND superseded_by=?')
      .bind(nextId,name,profile,JSON.stringify(draft),draft.totalCents,Date.now(),id,nextId)
  ]);
  if(!results[0].meta.changes||!results[1].meta.changes)throw new Error('QUOTE_NOT_FOUND');
  return {id:nextId,name,profile,...draft,revisedFrom:id};
}
export async function deleteQuote(id:string){
  const result=await run("UPDATE quotes SET deleted_at=? WHERE id=? AND deleted_at=0 AND superseded_by=''",Date.now(),id);
  if(!result.meta.changes)throw new Error('QUOTE_NOT_FOUND');
}
export async function addMessage(id:string,role:string,body:string,status='saved',messageId=crypto.randomUUID(),card?:ChatCardData,author?:{id:string;name:string},providerMessageId?:string,media?:ChatMedia,createdAt=Date.now()){await db().batch([db().prepare('INSERT OR IGNORE INTO messages (id,conversation_id,role,body,status,card_data,created,author_id,author_name,media_data) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(messageId,id,role,body,status,card?JSON.stringify(card):'',createdAt,author?.id||'',author?.name||'',media?JSON.stringify(media):''),db().prepare('UPDATE conversations SET updated=? WHERE id=?').bind(Date.now(),id)]);if(providerMessageId){const {linkMessage}=await import('./zapi');await linkMessage(providerMessageId,messageId);}return messageId;}
export async function identifyMercadoPhoneCustomer(id:string,options?:{row?:Record<string,any>;defer?:boolean;client?:()=>ReturnType<typeof erp>}){
  const c=options?.row||await one('SELECT * FROM conversations WHERE id=?',id);
  if(!c)return {status:'unavailable' as const};
  if(String(c.phone||'').startsWith('lid:'))return {status:'unavailable' as const};
  const phone=normalizePhone(c.phone);
  if(phone.length<10||phone.length>15)return {status:'unavailable' as const};
  const age=Date.now()-Number(c.customer_checked_at||0);
  if(c.customer_status==='verified')return {status:'verified' as const,id:c.customer_id,name:c.customer_name};
  if(c.customer_status==='not_found'&&age<24*60*60*1000)return {status:'not_found' as const};
  if(c.customer_status==='ambiguous'&&age<24*60*60*1000)return {status:'ambiguous' as const};
  if(c.customer_status==='error'&&age<5*60*1000)return {status:'error' as const};
  if(options?.defer)return {status:'unchecked' as const};
  try{
    const customer=await (await (options?.client||erp)()).findCustomerByPhone(phone);
    if(customer){
      await run("UPDATE conversations SET customer_status='verified',customer_id=?,customer_name=?,customer_checked_at=?,profile='lojista' WHERE id=?",customer.id,customer.name,Date.now(),id);
      if(c.customer_status!=='verified')await addMessage(id,'note','Cliente identificado automaticamente no MercadoPhone.');
      return {status:'verified' as const,...customer};
    }
    await run("UPDATE conversations SET customer_status='not_found',customer_id=NULL,customer_name='',customer_checked_at=? WHERE id=?",Date.now(),id);
    return {status:'not_found' as const};
  }catch(error){
    if(error instanceof ErpError&&error.code==='AMBIGUOUS_CUSTOMER_PHONE'){
      await run("UPDATE conversations SET customer_status='ambiguous',customer_id=NULL,customer_name='',customer_checked_at=? WHERE id=?",Date.now(),id);
      return {status:'ambiguous' as const};
    }
    await run("UPDATE conversations SET customer_status='error',customer_id=NULL,customer_name='',customer_checked_at=? WHERE id=?",Date.now(),id);
    return {status:'error' as const};
  }
}
export async function latestCeciInbound(id:string){
  return await one("SELECT rowid AS seq,id,created FROM messages WHERE conversation_id=? AND role='user' AND deleted_at=0 AND author_id!='whatsapp-social' ORDER BY rowid DESC LIMIT 1",id);
}
export async function resetCeciOrder(id:string){
  const memory=readCeciMemory(await getSetting('ceci:memory:'+id));
  memory.cart=[];memory.lastOptions=[];memory.currentQuoteId='';memory.pending='';memory.nextAction='';memory.updatedAt=Date.now();
  await setting('ceci:memory:'+id,memory);
}
export async function beginCeciSession(id:string,firstMessageId:string,day?:string,knownAt=0){
 const first=await one("SELECT rowid AS seq FROM messages WHERE id=? AND conversation_id=? AND role='user'",firstMessageId,id);
 if(!first)return;
 await db().batch([
  db().prepare('DELETE FROM settings WHERE key IN (?,?,?)').bind('ceci:memory:'+id,'ceci:progress:'+id,'ceci:retry:'+id),
  db().prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('ceci:session:'+id,JSON.stringify({firstSeq:Number(first.seq),at:Date.now(),...(day?{day,knownAt}:{})}))
 ]);
}
export async function forgetCeciMemory(id:string){await run('DELETE FROM settings WHERE key IN (?,?)','ceci:memory:'+id,'ceci:progress:'+id);}
export type CeciReply={body:string;handoff:boolean;card?:ChatCardData;parts?:{body:string;card?:ChatCardData}[];target:number;result:AgentResult;quoteId:string;deletedCount:number};
export async function chatReply(id:string,options?:{signal?:AbortSignal;target?:number}):Promise<CeciReply|undefined>{
  let replyStarted=Date.now();
  let c=await one('SELECT * FROM conversations WHERE id=?',id);
  if(!c||c.status!=='bot')return;
  const inbound=await latestCeciInbound(id);
  if(!inbound)return;
  const target=options?.target??Number(inbound.seq);
  const audit=c.channel==='test'?(kind:string,data:unknown)=>automaticEvidence(id,target,kind,data):async(_kind:string,_data:unknown)=>{};
  const deletedCount=Number((await one('SELECT COUNT(*) AS total FROM messages WHERE conversation_id=? AND deleted_at>0',id))?.total||0);
  // Share only a read already in flight for this turn; later guards always
  // re-read ownership, deletions and the newest inbound in one DB snapshot.
  let checking:Promise<void>|undefined;
  const readActive=async()=>{
    const current=await one("SELECT status,(SELECT COUNT(*) FROM messages WHERE conversation_id=? AND deleted_at>0) AS deletedCount,(SELECT rowid FROM messages WHERE conversation_id=? AND role='user' AND deleted_at=0 AND author_id!='whatsapp-social' ORDER BY rowid DESC LIMIT 1) AS seq FROM conversations WHERE id=?",id,id,id);
    if(options?.signal?.aborted)throw new Error('CECI_TIMEOUT');
    if(current?.status!=='bot')throw new Error('CECI_STOPPED');
    if(Number(current.deletedCount)!==deletedCount||Number(current.seq)!==target)throw new Error('CECI_SUPERSEDED');
  };
  const active=()=>options?.signal?.aborted?Promise.reject(new Error('CECI_TIMEOUT')):(checking??=readActive().finally(()=>{checking=undefined;}));
  await active();
  const imageReads=new Map<string,import('../chat-media').ImageReading>();
  // Convert all unanswered voice fragments in this turn before determining the
  // product or calling the conversation model, retaining the original attachment.
  if(c.channel==='whatsapp_web'){
    const [start,ack,agent]=await Promise.all([getSetting('ceci:session:'+id),getSetting('ceci:answered:'+id),one("SELECT MAX(rowid) AS seq FROM messages WHERE conversation_id=? AND role='agent' AND author_id!='whatsapp-auto-greeting' AND deleted_at=0 AND rowid<=?",id,target)]);
    const firstSeq=Number(start?.firstSeq||0),answered=Number(ack?.seq||0),lastAgent=Number(agent?.seq||0);
    const audio=await all("SELECT id,media_data FROM messages WHERE conversation_id=? AND role='user' AND deleted_at=0 AND rowid>? AND rowid<=? AND CASE WHEN json_valid(media_data) THEN json_extract(media_data,'$.kind') END='audio' ORDER BY rowid",id,Math.max(firstSeq-1,answered,lastAgent),target);
    const photos=await all("SELECT id FROM messages WHERE conversation_id=? AND role='user' AND deleted_at=0 AND rowid>? AND rowid<=? AND CASE WHEN json_valid(media_data) THEN json_extract(media_data,'$.kind') END='image' ORDER BY rowid DESC LIMIT 2",id,Math.max(firstSeq-1,answered,lastAgent),target);
    if(photos.length){
      const {readImage}=await import('./ceci-vision');
      const seen=await Promise.all(photos.map(async photo=>[String(photo.id),await readImage(photo.id,options?.signal)] as const));
      for(const [message,reading] of seen)imageReads.set(message,reading);
      await active();
      replyStarted=Date.now(); // Catalog still gets a meaningful lookup window after image analysis.
    }
    if(audio.length){const {transcribeAudio}=await import('./ceci-audio');for(const message of audio){await active();await transcribeAudio(message.id,options?.signal||AbortSignal.timeout(25000));}
      // The same context guard used for the first text also applies to speech.
      const first=await one("SELECT rowid AS seq,body FROM messages WHERE conversation_id=? AND role='user' AND deleted_at=0 ORDER BY rowid LIMIT 1",id);
      if(!(await getSetting('ceci:session:'+id))?.day&&Number(first?.seq)===target&&audio.length===1){const {continuationWithoutContext}=await import('./zapi-inbox');if(continuationWithoutContext(String(first?.body||'')))throw new Error('CECI_AUDIO_CONTEXT');}
      if(audio.some(message=>parseMedia(message.media_data)?.openingGuard)){const {clearConversationOpening}=await import('./zapi-inbox');const fragments=await all("SELECT body FROM messages WHERE conversation_id=? AND role='user' AND deleted_at=0 AND rowid>? AND rowid<=? ORDER BY rowid",id,Math.max(firstSeq-1,answered,lastAgent),target);if(!clearConversationOpening(fragments.map(m=>m.body).join(' ')))throw new Error('CECI_AUDIO_CONTEXT');}
    }
  }
  await active();
  const [productionConfig,key,session]=await Promise.all([config(),secret('OPENAI_API_KEY'),getSetting('ceci:session:'+id)]);
  const sessionStart=Number(session?.firstSeq||0);const dailyCatalog=!!session?.day&&(await (await import('./daily-inbox')).sessionPolicy()).mode==='daily';
  const history=await all("SELECT rowid AS seq,id,role,body,card_data,created,CASE WHEN json_valid(media_data) AND json_extract(media_data,'$.kind')='image' THEN media_data END AS photo,CASE WHEN json_valid(media_data) AND json_extract(media_data,'$.kind') IN ('video','document') THEN media_data END AS supportMedia FROM messages WHERE conversation_id=? AND rowid<=? AND rowid>=? AND deleted_at=0 AND role IN ('user','assistant','agent') AND id NOT LIKE 'holiday-notice-%' AND id NOT LIKE 'daily-fallback-%' AND author_id NOT IN ('whatsapp-auto-greeting','whatsapp-social') ORDER BY rowid DESC LIMIT 40",id,target,sessionStart);
  const rawMessages=history.reverse() as {seq:number;id:string;role:string;body:string;created:number;photo?:string;supportMedia?:string}[];
  const photoGeneric=(caption:string)=>!caption.trim()||/^(?:oi|olá|bom dia|boa tarde|boa noite|foto|foto da peça|essa|esse|essa peça|esse modelo|quanto (?:custa|fica)(?: (?:essa|esse|esta|este)(?: peça| produto| modelo)?)?|qual (?:é )?o (?:valor|preço)(?: (?:dessa|desse) (?:peça|produto))?|valor|preço|vocês têm|vcs tem|tem essa peça|tem essa|tem esse|tem|cotação|orçamento)[.!?\s]*$/iu.test(caption.trim());
  let visualInTurn=false,photoNeedsTeam=false,photoUnreadable=false,photoUnavailable=false;
  const storedMessages=rawMessages.flatMap(m=>{
    const photo=parseMedia(m.photo);
    if(m.role!=='user')return [m];
    if(m.supportMedia){const caption=parseMedia(m.supportMedia)?.caption?.trim();return caption?[{...m,body:caption}]:[];}
    if(photo?.kind!=='image')return [m];
    const observed=imageReads.get(m.id)||photo.imageReading;
    const caption=photo.caption.trim(),generic=photoGeneric(caption);
    if(imageReads.has(m.id)){
      if(observed?.kind==='team')photoNeedsTeam=true;
      if(generic&&(observed?.kind==='unavailable'||!observed))photoUnavailable=true;
      if(generic&&observed?.kind==='unclear')photoUnreadable=true;
    }
    if(observed?.kind!=='part')return generic?[]:[{...m,body:caption}];
    const typed=generic?null:catalogFollowupLines(caption),typedPart=typed?.length===1&&typed[0].family&&!typed[0].device&&!typed[0].sku;
    const visible=observed.items.map(item=>[item.part,item.model].filter(Boolean).join(' '));
    // Preserve a typed request. Only complete a typed part with a legible
    // model from the photo when the two observations describe the same item.
    const sole=observed.items.length===1?observed.items[0]:null;
    const fromPhoto=generic?visible.join('\n'):typedPart&&sole?.model&&(!sole.part||catalogFollowupLines(sole.part)?.[0]?.family===typed?.[0]?.family)?caption+' '+sole.model:'';
    if(fromPhoto&&imageReads.has(m.id))visualInTurn=true;
    return fromPhoto||!generic?[{...m,body:fromPhoto||caption}]:[];
  });
  const messages=storedMessages.flatMap(m=>{if(m.role!=='user')return [m];const body=purchaseText(m.body);return body?[{...m,body}]:[];});
  const {dailyGreeting}=await import('../ceci-session-policy');const newGreeting=dailyCatalog&&messages.length>0&&messages.length<=4&&messages.every(m=>m.role==='user'&&dailyGreeting(m.body));
  const quickOpening=c.channel==='whatsapp_web'&&productionConfig.flowMode==='catalog_handoff'&&productionConfig.catalogPricing==='lojista'&&c.profile!=='consumidor_final'&&(openingGreeting(messages)||newGreeting);
  let clientPromise:ReturnType<typeof erp>|undefined;
  const client=()=>clientPromise??=erp(c!.channel==='whatsapp_web'?{signal:options?.signal,timeoutMs:8000}:undefined);
  // A hello does not need a remote customer lookup. For a commercial turn,
  // reuse the authenticated ERP client for identity and exact product checks.
  const [identity,testPolicy]=await Promise.all([identifyMercadoPhoneCustomer(id,{row:c,defer:quickOpening,client}),c.channel==='test'?ensureTestPolicy(id):null]);
  await active();
  if(!quickOpening)c=(await one('SELECT * FROM conversations WHERE id=?',id))!;
  const cfg=testPolicy?{...productionConfig,model:testPolicy.models.ceci}:productionConfig;
  if(!key)throw new Error('Conecte a OpenAI em Integrações para testar a IA.');
  const profile=c.profile==='nao_identificado'&&(commercialProfileEvidence(messages)!==null||cfg.flowMode==='catalog_handoff'&&cfg.catalogPricing==='lojista')?'lojista':c.profile;
  const memory=readCeciMemory(await getSetting('ceci:memory:'+id));
  const staleStickerOnly=!!memory.listClarifications?.length&&memory.listClarifications.every(l=>!purchaseText(l));
  if(memory.listClarifications?.some(l=>!purchaseText(l))){
    memory.listClarifications=memory.listClarifications.map(purchaseText).filter(Boolean);
    memory.pending=memory.pending.split('; ').filter(l=>!/^\s*\[(?:figurinha|sticker)\]/i.test(l)).join('; ');
    if(!memory.listClarifications.length&&memory.nextAction==='Esclarecer o item pendente.')memory.nextAction='';
  }
  const tail=messages.slice(messages.findLastIndex(m=>m.role!=='user')+1);
  const photoOnly=!tail.some(m=>!photoGeneric(m.body));
  if(c.channel==='whatsapp_web'){
    const {supportReply,supportTopic,wantsAttendant,plausibleProduct,newProductQuestion}=await import('./ceci-support');
    const rawTurn=rawMessages.slice(rawMessages.findLastIndex(m=>m.role!=='user')+1);
    const captionOf=(m:typeof rawMessages[number])=>{const file=parseMedia(m.photo||m.supportMedia);return file?file.caption:m.body;};
    const customerText=rawTurn.map(captionOf).join('\n').trim();
    const explicitHuman=wantsAttendant(customerText);
    // An explicit request about an order, invoice, warranty or video takes
    // priority over product names used just to explain that request.
    const plainTopic=supportTopic(customerText);
    const attachment=rawTurn.map(m=>parseMedia(m.photo||m.supportMedia)).filter(Boolean).at(-1);
    const visualQuote=visualInTurn&&!plainTopic&&(!memory.support||/pre[cç]o|valor|quanto|cota[cç][aã]o|or[cç]amento|voc[eê]s t[eê]m/i.test(customerText));
    const nextPieces=memory.support?catalogFollowupLines(customerText):null;
    const explicitProductList=!!nextPieces?.length&&nextPieces.every(line=>line.family&&line.device||line.sku)&&!/^(?:#?\d+)$/.test(customerText);
    const newQuote=newProductQuestion(customerText)||!plainTopic&&(visualQuote||explicitProductList||!memory.support&&plausibleProduct(customerText));
    const pendingQuote=!!memory.listClarifications?.length||!!memory.currentQuoteId;
    const followupSale=/^\s*(?:obrigad[oa]|ok|certo|combinado|perfeito|beleza|valeu|sim|nao|não|pode separar|pode mandar|vou levar|fico com|quero essa|quero esse)\b/i.test(customerText);
    const topic=plainTopic||(photoNeedsTeam?'arquivo':memory.support?.topic||supportTopic(customerText,attachment))||'geral';
    const inferredSupport=!newQuote&&(!pendingQuote||!!plainTopic||!!attachment||!!memory.support)&&(!followupSale||!!plainTopic||!!attachment||!!memory.support);
    const useSupport=explicitHuman||(!newQuote||photoNeedsTeam)&&(photoNeedsTeam||!!plainTopic||!!attachment||!!memory.support&&inferredSupport||
      inferredSupport&&!quickOpening&&!newGreeting&&!!customerText&&dailyCatalog);
    // Keep the current photo quotation clarification when they asked for a price.
    if(useSupport&&!(explicitHuman===false&&!plainTopic&&!photoNeedsTeam&&photoOnly&&(photoUnreadable||photoUnavailable)&&/pre[cç]o|valor|quanto|cota[cç][aã]o|or[cç]amento/i.test(customerText))){
      const recent=rawMessages.slice(-9).map(m=>{
        const file=parseMedia(m.photo||m.supportMedia);
        const observed=imageReads.get(m.id);
        return {role:m.role,body:captionOf(m),media:file&&observed?{...file,imageReading:observed}:file};
      });
      const support=await supportReply({model:cfg.model,key,instructions:cfg.instructions,hours:cfg.hours,topic,state:memory.support,recent,customerText,explicitHuman,photoNeedsReview:photoNeedsTeam,signal:options?.signal});
      await active();
      memory.support=support.state;memory.introduced=true;
      const handoff=support.handoff?{reason:'atendimento_geral',summary:support.summary||'Cliente pediu ajuda com o atendimento geral.',quoteId:null,messageId:inbound.id}:undefined;
      if(handoff){memory.pending='Conferir a solicitação e os anexos da conversa.';memory.nextAction='Continuar com o atendimento humano sem pedir novamente os dados enviados.';}
      return {body:support.body,handoff:!!handoff,target,deletedCount,quoteId:'',result:{text:support.body,nextStep:'',memory,profile:c.profile,checkedAt:0,previousQuoteId:'',...(handoff?{handoff}:{})}};
    }
    if(newQuote||pendingQuote)delete memory.support;
  }
  if(photoNeedsTeam||photoOnly&&(photoUnreadable||photoUnavailable)){
    const body=photoNeedsTeam?'Recebi a imagem. Vou passar para a equipe conferir com você.':photoUnavailable?'Não consegui abrir a foto aqui. Pode reenviar como uma foto normal ou me dizer a peça e o modelo?':'Não consegui identificar a peça e o modelo com segurança pela foto. Pode me dizer qual é a peça e para qual aparelho?';
    const handoff=photoNeedsTeam?{reason:'atendimento_humano' as const,summary:'O cliente enviou uma imagem que precisa de conferência da equipe. Nenhum pagamento ou dado do documento foi confirmado.',quoteId:null,messageId:inbound.id}:undefined;
    await active();
    return {body,handoff:!!handoff,target,deletedCount,quoteId:'',result:{text:body,nextStep:'',memory,profile,checkedAt:0,previousQuoteId:memory.currentQuoteId,...(handoff?{handoff}:{})}};
  }
  const latestCard=await one("SELECT card_data,created FROM messages WHERE conversation_id=? AND rowid>=? AND deleted_at=0 AND CASE WHEN json_valid(card_data) THEN json_extract(card_data,'$.type') ELSE NULL END='quote' ORDER BY rowid DESC LIMIT 1",id,sessionStart);
  const card=latestCard?parseChatCard(latestCard.card_data):null;
  if(card?.type==='quote'&&card.status!=='approved'&&Number(latestCard!.created)>memory.updatedAt){
    memory.cart=card.items.map(item=>({productId:item.productId,quantity:item.quantity}));
    memory.currentQuoteId=card.id;mergeProducts(memory,card.items.map(item=>({id:item.productId,name:item.name})));
  }
  let quotePresentedAt=0;
  if(memory.currentQuoteId){
    const presented=await one("SELECT created FROM messages WHERE conversation_id=? AND deleted_at=0 AND CASE WHEN json_valid(card_data) THEN json_extract(card_data,'$.id') ELSE NULL END=? ORDER BY rowid DESC LIMIT 1",id,memory.currentQuoteId);
    const valid=c.channel==='test'||await one("SELECT id FROM quotes WHERE id=? AND conversation_id=? AND deleted_at=0 AND superseded_by=''",memory.currentQuoteId,id);
    if(presented&&valid)quotePresentedAt=Number(presented.created);else memory.currentQuoteId='';
  }
  const introduced=memory.introduced||!!await one("SELECT id FROM messages WHERE conversation_id=? AND rowid>=? AND role IN ('assistant','agent') AND deleted_at=0 AND id NOT LIKE 'holiday-notice-%' AND id NOT LIKE 'daily-fallback-%' AND author_id!='whatsapp-auto-greeting' LIMIT 1",id,session?.day?sessionStart:0);
  const discover=(predicates:((name:string,id:number)=>boolean)[],deadline:number)=>discoverCatalogNames(predicates,async(n,signal)=>(await client()).inventory({page:n,limit:300,signal}),deadline,active);
  const loadCatalog=async(query:string)=>{
    const candidates=await catalogCandidates(query,dailyCatalog),matches=catalogMatcher(query,dailyCatalog);
    const service=await client();
    const items:CatalogItem[]=[];
    let checkedAt=Date.now();
    const verify=async(candidates:{id:number;name:string}[])=>{for(let index=0;index<candidates.length;index+=8){
      await active();
      const batch=await Promise.all(candidates.slice(index,index+8).map(async candidate=>{
        try{
          const found=await service.product(candidate.id);
          if(!found||!Number.isFinite(found.checkedAt)||Date.now()-found.checkedAt>60_000||found.checkedAt>Date.now())return {productId:candidate.id,name:candidate.name,stock:null,unitCents:null,status:'unconfirmed' as const};
          const product=productForQuote(found.item,centerCellPolicy('lojista'));
          if(product.id!==candidate.id||!matches(product.name))return {productId:candidate.id,name:candidate.name,stock:null,unitCents:null,status:'unconfirmed' as const};
          checkedAt=Math.min(checkedAt,found.checkedAt);
          return {productId:product.id,name:product.name,stock:product.stock,unitCents:product.priceCents,
            status:product.canQuote?'available' as const:product.stock===0?'unavailable' as const:'unconfirmed' as const};
        }catch{return {productId:candidate.id,name:candidate.name,stock:null,unitCents:null,status:'unconfirmed' as const};}
      }));
      items.push(...batch);
    }};
    await verify(candidates);
    if(!items.some(item=>item.status==='available')){
      const wider=await discover([matches],Math.min(replyStarted+14500,Date.now()+4500));
      const known=new Set(items.map(i=>i.productId));
      const extra=wider.hits.filter(h=>!known.has(h.id));await verify(extra);
      if(!wider.complete&&!items.some(i=>i.status==='available'))throw new Error('ERP_SEARCH_INCOMPLETE');
    }
    await audit('catalog',{query,items,total:items.length,checkedAt});
    return {items,total:items.length,checkedAt};
  };
  const catalogReads=new Map<string,ReturnType<typeof loadCatalog>>();
  const listCatalog=(query:string)=>{const key=query.trim().toLowerCase();let found=catalogReads.get(key);if(!found){found=loadCatalog(query);catalogReads.set(key,found);}return found;};
  // This path runs before the one-product prefetch and before any model may hand off.
  // After a catalog handoff, handle only the new price requests since the last answer.
  const afterQueue=Number(session?.catalogSince||0);
  const followupTurn=afterQueue?storedMessages.slice(storedMessages.findLastIndex(m=>m.role!=='user')+1).filter(m=>m.seq>afterQueue):[];
  const followup=followupTurn.length&&!memory.listClarifications?.length&&catalogFollowupLines(followupTurn.at(-1)!.body)
    ?catalogFollowupLines(followupTurn.filter(m=>catalogFollowupLines(m.body)).map(m=>m.body).join('\n')):null;
  const lines=cfg.flowMode==='catalog_handoff'&&profile==='lojista'?(followup||planPieces(storedMessages,memory.listClarifications)||(visualInTurn?catalogFollowupLines(tail.map(m=>m.body).join('\n')):null)):null;
  // Old open chats may already have displayed the prices and asked about a
  // sticker. On a simple acknowledgement, finish the handoff without re-quoting.
  if(cfg.flowMode==='catalog_handoff'&&staleStickerOnly&&memory.lastOptions.length&&!lines&&/^(?:ok|obg|obrigad[oa]|valeu|blz|beleza|certo|sim|isso|era (?:s[oó] )?(?:isso|a figurinha)|[ée] (?:s[oó] )?(?:isso|uma figurinha))[ !.]*$/i.test(messages.at(-1)?.body.trim()||'')){
    const body='Vou chamar uma atendente para continuar com você.';
    memory.nextAction='Continuar com a equipe.';
    return {body,handoff:true,target,deletedCount,quoteId:'',result:{text:body,nextStep:'',memory,profile,checkedAt:0,previousQuoteId:memory.currentQuoteId,handoff:{reason:'catalogo_listado',summary:'Opções já apresentadas: '+memory.lastOptions.join(', ')+'. '+memory.pending,quoteId:null,messageId:inbound.id}}};
  }
  if(cfg.flowMode==='catalog_handoff'&&memory.listClarifications?.length&&!lines){
    const missing=memory.listClarifications.join('; ');memory.listClarifications=[];memory.pending='Equipe esclarecer: '+missing;
    const body='Vou chamar a equipe para conferir o que ficou pendente com você.';
    return {body,handoff:true,target,deletedCount,quoteId:'',result:{text:body,nextStep:'',profile,memory,checkedAt:0,previousQuoteId:memory.currentQuoteId,handoff:{reason:'informacao_nao_confirmada',summary:memory.pending+' — resposta do cliente: '+inbound.body,quoteId:null,messageId:inbound.id}}};
  }
  if(lines){
    const indexReads=new Map<string,Promise<{id:number;name:string}[]>>();
    const candidatesFor=(hint:string)=>{
      let result=indexReads.get(hint);
      if(!result){result=all('SELECT id,name FROM products WHERE search LIKE ? ORDER BY name,id',sqlLike(hint)).then(rows=>rows.map(r=>({id:Number(r.id),name:String(r.name)})));indexReads.set(hint,result);}
      return result;
    };
    const readSku=async(sku:number)=>{const found=await (await client()).product(sku);if(!found)return null;return {...productForQuote(found.item,centerCellPolicy(profile)),at:found.checkedAt};};
    const lookup=await resolvePieces(lines,{active,deadline:Math.min(replyStarted+9000,Date.now()+9500),find:async line=>{const hint=indexHints(line)[0];return hint?candidatesFor(hint):[];},read:readSku});
    const missing=lookup.filter(row=>!row.items.length&&!row.line.sku&&!row.line.unclear);
    if(missing.length){
      const deadline=Math.min(replyStarted+14500,Date.now()+8000);
      const checks=missing.map(({line})=>{const digit=line.device.match(/\d+/)?.[0];return (name:string,id:number)=>(!digit||name.includes(digit))&&exactLineMatch(line,name,id);});
      const live=await discover(checks,deadline-2400);
      const refreshed=await resolvePieces(missing.map(r=>r.line),{active,deadline,find:async()=>live.hits,read:readSku});
      for(const [i,r] of missing.entries()){
        const f=refreshed[i],uncertain=!live.complete||r.state==='unverified'||f.state==='unverified';
        if(f.items.length){Object.assign(r,f,{state:uncertain?'partial':f.state});continue;}
        r.state=uncertain?'unverified':f.state==='unavailable'||r.state==='unavailable'?'unavailable':'not_found';
      }
    }
    const notes:string[]=[],clarify:string[]=[],catalog:CatalogItem[]=[];
    for(const r of lookup){
      const label=pieceLabel(r.line.label);
      catalog.push(...r.items.map(p=>lookup.length===1?p:{...p,requestLabel:label}));
      if(r.state==='clarify')clarify.push(r.line.label);
      if(r.state==='not_found')notes.push(r.line.family==='button'?'Ainda não confirmei o código de '+label+' no catálogo.':'Não encontrei uma opção para '+label+' pelo nome no catálogo.');
      if(r.state==='unavailable')notes.push('Para '+label+', não encontrei uma opção disponível agora.');
      if(r.state==='unverified')notes.push('Ainda não consegui confirmar o preço e a disponibilidade de '+label+'.');
      await audit('catalog',{query:label,items:r.items,total:r.items.length,checkedAt:r.checkedAt});
    }
    memory.introduced=true;memory.lastOptions=[...new Set(catalog.map(p=>p.productId))];mergeProducts(memory,catalog.map(p=>({id:p.productId,name:p.name})));
    const unresolved=lookup.filter(r=>r.state!=='confirmed').map(r=>r.line.label+' ('+r.state+')');
    memory.listClarifications=clarify;memory.pending=unresolved.join('; ');memory.nextAction=clarify.length?'Esclarecer o item pendente.':'Continuar com a equipe.';
    const toClarify=lookup.find(r=>r.state==='clarify');
    const jointModelQuestion=lookup.length>1&&lookup.every(r=>r.state==='clarify'&&r.line.family&&!r.line.device&&!r.line.modelChoices?.length);
    const follow=jointModelQuestion?'Essas peças são para qual modelo? Se forem para aparelhos diferentes, me diga o modelo de cada uma.':toClarify?askMissing(toClarify.line):followup?'':'Vou chamar uma atendente para continuar com você.';
    const closing=[...notes,follow].filter(Boolean).join('\n');
    const device=lookup.length===1?pieceLabel(lookup[0].line.device):'';
    const intro=catalog.length?(lookup.length===1?(device?'Para o '+device+', confirmei ':'Confirmei ')+(catalog.length===1?'esta opção:':'estas opções:'):'Separei as opções para as peças que você pediu:'):notes.length?'Conferi o seu pedido:':'';
    const result:AgentResult={catalogContinuation:true,text:intro,nextStep:closing,memory,profile,checkedAt:Math.min(...lookup.map(r=>r.checkedAt)),previousQuoteId:memory.currentQuoteId,catalog,
      ...(!clarify.length?{handoff:{reason:catalog.length?'catalogo_listado':'informacao_nao_confirmada',summary:lookup.map(r=>r.line.label+': '+((r.items.map(p=>p.productId+' '+p.name).join(', ')||r.state)+(r.state==='partial'?' — conferir as demais opções na loja':''))).join('; '),quoteId:null,messageId:inbound.id}}:{})};
    await active();
    // Keep every pending line visible even when a long order exceeds the channel text limit.
    const split=closing.length>850;
    const parts:NonNullable<CeciReply['parts']>=catalog.length?catalogMessages(intro,catalog,result.checkedAt,split?'':closing,true):[];
    if(split||!parts.length){
      let body=catalog.length?'':intro;
      for(const line of [...notes,follow].filter(Boolean)){if(body.length+line.length+2>3000){parts.push({body});body='';}body+=(body?'\n':'')+line;}
      if(body)parts.push({body});
    }
    return {...parts[0],parts,handoff:!!result.handoff,target,result,quoteId:'',deletedCount};
  }
  const signature=JSON.stringify(['shared-catalog-v1',cfg.flowMode,cfg.catalogPricing,cfg.model,cfg.name,cfg.greeting,cfg.instructions,cfg.handoff]);
  const stored=await getSetting('ceci:progress:'+id);
  const checkpoint=stored?.target===target&&stored?.deletedCount===deletedCount&&stored?.signature===signature&&Date.now()-stored.at<10*60_000?stored.value as AgentCheckpoint:undefined;
  const lastUser=messages.filter(m=>m.role==='user').at(-1);
  const lastAnswer=lastUser?messages.slice(0,messages.indexOf(lastUser)).filter(m=>m.role!=='user').at(-1)?.body||'':'';
  const confirming=!!lastUser&&!!memory.currentQuoteId&&quotePresentedAt>0&&lastUser.created>=quotePresentedAt&&confirmsPurchase(lastUser.body,lastAnswer,memory.cart);
  const {multipleCatalogRequests}=await import('./ceci-catalog');const suggested=checkpoint||confirming||profile!=='lojista'||dailyCatalog&&multipleCatalogRequests(messages)?'':initialCatalogQuery(messages,cfg.flowMode==='catalog_handoff');
  const initialCatalog=suggested?await listCatalog(suggested).then(found=>found.total?{query:suggested,...found}:undefined).catch(()=>undefined):undefined;
  const lookups=checkpoint||initialCatalog||confirming?[]:await Promise.allSettled(initialProductQueries(messages).map(async busca=>{const found=await searchProducts(busca,c!.profile);return {busca,items:found.items.slice(0,12).map(p=>({id:Number(p.id),name:String(p.name)})),count:found.total};}));
  for(const lookup of lookups)if(lookup.status==='fulfilled')await audit('search',{query:lookup.value.busca,items:lookup.value.items,total:lookup.value.count});
  const initialCandidates=lookups.flatMap(result=>result.status==='fulfilled'?[result.value]:[]);
  const compact=testPolicy?compactAgentHistory(messages):null;
  const contextSaved=compact?Math.max(0,new TextEncoder().encode(JSON.stringify(messages.map(m=>({id:m.id,role:m.role,body:m.body,created:m.created})))).length-new TextEncoder().encode(JSON.stringify(compact.messages.map(m=>({id:m.id,role:m.role,body:m.body,created:m.created})))).length):0;
  await active();
  const result=await runCeciAgent({checkpoint,initialCandidates,initialCatalog,dailyCatalog,representedProducts:compact?.represented,config:cfg,context:{profile,customerStatus:identity.status,customerName:'name' in identity?String(identity.name||''):'',introduced},memory,messages:compact?.messages||messages,quotePresentedAt,ports:{
    active,
    checkpoint:async value=>{await active();await setting('ceci:progress:'+id,{target,deletedCount,signature,at:Date.now(),value});},
    respond:async(instructions,input,tools)=>{
      const payload={model:cfg.model,store:false,max_output_tokens:quickOpening?1000:1800,reasoning:{effort:'low'},instructions:quickOpening?instructions+'\nNeste turno o cliente apenas cumprimentou. Responda naturalmente, com saudação breve e uma pergunta útil sobre peça/modelo, seguindo o tom configurado. O cadastro será consultado antes de qualquer informação comercial.':instructions,input,tools:quickOpening?tools.filter(t=>t.name==='responder_cliente'||t.name==='encaminhar_humano'):tools,tool_choice:'required',parallel_tool_calls:false};
      const onDiagnostic=async(value:import('./ceci-model-client').ModelDiagnostic)=>{if(!testPolicy){const {blockProduction}=await import('./ceci-production-health');await blockProduction(value.reason);}await setting('ceci:modelDiagnostic:'+id,value);console.warn('ceci_openai_status',value.status,value.reason);};
      const data=testPolicy?await requestTestModel({id,role:'ceci',key,payload,signal:options?.signal,contextBefore:new TextEncoder().encode(JSON.stringify(payload)).length+contextSaved,onDiagnostic}):await requestCeciModel({key,signal:options?.signal,payload,onDiagnostic});
      await run('DELETE FROM settings WHERE key=?','ceci:modelDiagnostic:'+id);
      return Array.isArray(data.output)?data.output:[];
    },
    search:async(query)=>{const found=await searchProducts(query,c!.profile);await audit('search',{query,total:found.total,items:found.items.map(p=>({id:p.id,name:p.name}))});return {total:found.total,items:found.items.slice(0,12).map(p=>({id:Number(p.id),name:String(p.name)}))};},
    catalog:listCatalog,
    inspect:async(ids)=>{
      const service=await client();let checkedAt=Date.now();
      const items=await Promise.all(ids.map(async productId=>{
        const found=await service.product(productId);
        if(!found)throw new Error('PRODUCT_NOT_FOUND');
        if(!Number.isFinite(found.checkedAt)||Date.now()-found.checkedAt>60000||found.checkedAt>Date.now())throw new Error('STALE_INVENTORY');
        const p=productForQuote(found.item,centerCellPolicy('lojista'));
        if(p.id!==productId)throw new Error('PRODUCT_NOT_FOUND');
        if(p.priceCents===null||p.priceCents<=0||p.stock===null)throw new Error('PRICE_UNAVAILABLE');
        checkedAt=Math.min(checkedAt,found.checkedAt);
        return {productId,name:p.name,stock:p.stock,unitCents:p.priceCents,available:p.canQuote};
      }));
      await audit('inspect',{items,checkedAt});
      return {items,checkedAt};
    },
    prepare:async(items)=>{const draft=await prepareQuote(await client(),items,centerCellPolicy('lojista'));await audit('prepare',draft);return draft;},
    restore:async(quoteId)=>{
      const previous=await one("SELECT card_data FROM messages WHERE conversation_id=? AND deleted_at=0 AND CASE WHEN json_valid(card_data) THEN json_extract(card_data,'$.id') ELSE NULL END=? ORDER BY rowid DESC LIMIT 1",id,quoteId);
      const parsed=previous?parseChatCard(previous.card_data):null;
      if(parsed?.type!=='quote')throw new Error('QUOTE_NOT_FOUND');
      return parsed.items.map(item=>({productId:item.productId,quantity:item.quantity}));
    },
    history:async(query)=>{
      const firstId=messages[0]?.id||'';
      const rows=query
        ? await all("SELECT id,role,body,created FROM messages WHERE conversation_id=? AND rowid>=? AND deleted_at=0 AND role IN ('user','assistant','agent') AND rowid<=? AND body LIKE ? ESCAPE '\\' ORDER BY rowid DESC LIMIT 30",id,sessionStart,target,'%'+query.replace(/[\\%_]/g,'\\$&')+'%')
        : await all("SELECT id,role,body,created FROM messages WHERE conversation_id=? AND rowid>=? AND deleted_at=0 AND role IN ('user','assistant','agent') AND rowid<(SELECT rowid FROM messages WHERE id=?) ORDER BY rowid DESC LIMIT 30",id,sessionStart,firstId);
      return rows.reverse() as {id:string;role:string;body:string;created:number}[];
    }
  }});
  await active();
  const quoteId=result.draft?crypto.randomUUID():'';
  let formatted:{body:string;card?:ChatCardData}={body:[result.text,result.nextStep].filter(Boolean).join('\n\n')};
  if(result.draft)formatted=quoteMessage(quoteId,result.draft,'lojista',result.text,{closing:result.nextStep,contextual:true});
  else if(result.catalog?.length){const parts=catalogMessages(result.text,result.catalog,result.checkedAt,result.nextStep);return {...parts[0],parts,handoff:!!result.handoff,target,result,quoteId,deletedCount};}
  else if(result.products?.length)formatted=productMessage(result.text,result.products,result.checkedAt,result.nextStep);
  return {...formatted,handoff:!!result.handoff,target,result,quoteId,deletedCount};
}
/** Commit only an answer to the current inbound batch; discarded generations have no order side effects. */
export async function publishCeciReply(id:string,reply:CeciReply){
  const c=await one('SELECT * FROM conversations WHERE id=?',id);
  if(c?.status!=='bot')throw new Error('CECI_STOPPED');
  if(Number((await latestCeciInbound(id))?.seq)!==reply.target)throw new Error('CECI_SUPERSEDED');
  if(Number((await one('SELECT COUNT(*) AS total FROM messages WHERE conversation_id=? AND deleted_at>0',id))?.total||0)!==reply.deletedCount)throw new Error('CECI_SUPERSEDED');
  const firstId='ceci-'+id+'-'+reply.target;
  const existing=!!await one('SELECT id FROM messages WHERE id=?',firstId);
  if(existing&&Number((await getSetting('ceci:answered:'+id))?.seq)>=reply.target&&(!reply.result.handoff||await one('SELECT id FROM messages WHERE id=?',firstId+'-handoff')))return;
  const {result}=reply,simulation=c.channel==='test';
  if(result.handoff?.reason==='compra_confirmada'&&!simulation){
    if(!await one("SELECT id FROM quotes WHERE id=? AND conversation_id=? AND deleted_at=0 AND superseded_by=''",result.handoff.quoteId,id))throw new Error('CECI_SUPERSEDED');
  }
  const verifySend=async()=>{
    if(simulation)return;
    const {activeHoliday,markHolidayObserved}=await import('./holiday');if(await activeHoliday()){await markHolidayObserved(id,reply.target);throw new Error('CECI_STOPPED');}
    const {productionIncident}=await import('./ceci-production-health');
    const [cfg,incident,paused]=await Promise.all([config(),productionIncident(),getSetting('ceci:manualPause')]);
    if(incident)throw new Error(incident.reason);
    if(!cfg.enabled||paused)throw new Error('CECI_STOPPED');
    if(c.channel==='whatsapp_web'){
      const {connection,instanceId}=await import('./zapi');if(!(await connection())?.connected)throw new Error('CECI_STOPPED');
      const guard=await getSetting('ceci:routeGuard:'+id),latest=await latestCeciInbound(id);
      if(guard?.messageId===latest?.id){const {inboxBoundary,protectedContact}=await import('./zapi-inbox');const instance=await instanceId(),boundary=await inboxBoundary(instance);if(!boundary||boundary.offline||boundary.epoch!==guard.epoch||await protectedContact(instance,Array.isArray(guard.phones)?guard.phones:[c.phone],id,{knownAt:Number(guard.knownAt||0),dailyDay:typeof guard.dailyDay==='string'?guard.dailyDay:undefined}))throw new Error('CECI_CONTEXT_PROTECTED');}
    }
    const live=await one("SELECT status,(SELECT MAX(rowid) FROM messages WHERE conversation_id=? AND role='user' AND deleted_at=0 AND author_id!='whatsapp-social') AS seq,(SELECT COUNT(*) FROM messages WHERE conversation_id=? AND deleted_at>0) AS deletedCount FROM conversations WHERE id=?",id,id,id);
    if(live?.status!=='bot')throw new Error('CECI_STOPPED');
    if(Number(live.seq)!==reply.target||Number(live.deletedCount)!==reply.deletedCount)throw new Error('CECI_SUPERSEDED');
  };
  let providerMessageId:string|undefined;
  if(reply.parts?.length){
    for(const [index,part] of reply.parts.entries()){
      const messageId=index===0?firstId:firstId+'-part-'+(index+1);
      if(await one('SELECT id FROM messages WHERE id=?',messageId))continue;
      if(simulation&&Number((await latestCeciInbound(id))?.seq)!==reply.target)throw new Error('CECI_SUPERSEDED');
      await verifySend();const providerMessageId=!simulation?await sendWhatsapp(c,part.body):undefined;
      await run('INSERT OR IGNORE INTO messages (id,conversation_id,role,body,status,card_data,created) VALUES (?,?,?,?,?,?,?)',messageId,id,'assistant',part.body,simulation?'saved':'accepted',part.card?JSON.stringify(part.card):'',Date.now());if(providerMessageId&&c.channel==='whatsapp_web'){const {linkMessage}=await import('./zapi');await linkMessage(providerMessageId,messageId);}
    }
  }else if(!simulation&&!existing){await verifySend();providerMessageId=await sendWhatsapp(c,reply.body);}
  // The message and the memory are saved together so another worker cannot answer the same batch.
  result.memory.updatedAt=Date.now();
  const previousQuoteId=result.previousQuoteId;
  if(result.draft)result.memory.currentQuoteId=reply.quoteId;
  const statements=[
    ...(!reply.parts?.length?[db().prepare('INSERT OR IGNORE INTO messages (id,conversation_id,role,body,status,card_data,created) VALUES (?,?,?,?,?,?,?)').bind(firstId,id,'assistant',reply.body,simulation?'saved':'accepted',reply.card?JSON.stringify(reply.card):'',Date.now())]:[]),
    db().prepare('DELETE FROM settings WHERE key IN (?,?)').bind('ceci:progress:'+id,'ceci:retry:'+id),
    db().prepare('UPDATE conversations SET profile=?,updated=? WHERE id=?').bind(result.profile,Date.now(),id),
    db().prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('ceci:memory:'+id,JSON.stringify(result.memory)),
    db().prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('ceci:answered:'+id,JSON.stringify({seq:reply.target}))
  ];
  if(result.draft&&!simulation){
    statements.push(db().prepare('INSERT INTO quotes (id,name,profile,conversation_id,data,total,created) VALUES (?,?,?,?,?,?,?)').bind(reply.quoteId,c.name,result.profile,id,JSON.stringify(result.draft),result.draft.totalCents,Date.now()));
    if(previousQuoteId)statements.push(db().prepare("UPDATE quotes SET superseded_by=? WHERE id=? AND conversation_id=? AND deleted_at=0 AND superseded_by='' ").bind(reply.quoteId,previousQuoteId,id));
  }
  await db().batch(statements);if(providerMessageId&&c.channel==='whatsapp_web'){const {linkMessage}=await import('./zapi');await linkMessage(providerMessageId,firstId);}
  if(result.draft&&!simulation)for(const line of result.draft.lines)await recordAddedProduct(db(),line.productId).catch(()=>{});
  if(result.handoff){
    if(!simulation&&(await one('SELECT status FROM conversations WHERE id=?',id))?.status!=='bot')return;
    const operation=await config();
    const queued=operation.sharedInbox&&operation.handoffAssignment==='manual';
    const attendant=simulation||queued?'a equipe':await routeToAttendant(id,operation.team);

    if(simulation)await run("UPDATE conversations SET status='human' WHERE id=?",id);
    if(result.handoff.reason==='compra_confirmada')await run("UPDATE messages SET card_data=json_set(card_data,'$.status','approved') WHERE conversation_id=? AND deleted_at=0 AND CASE WHEN json_valid(card_data) THEN json_extract(card_data,'$.id') ELSE NULL END=?",id,result.handoff.quoteId);
    const label=result.handoff.reason==='compra_confirmada'?'Compra confirmada após cotação':result.handoff.reason==='catalogo_listado'?'Produtos listados · aguardando atendente':result.handoff.reason==='atendimento_geral'?'Atendimento geral · conferência da equipe':result.handoff.reason;
    const order=result.memory.cart.map(item=>`${item.quantity} × ${result.memory.products.find(p=>p.id===item.productId)?.name||'Produto'} (cód. ${item.productId})`).join('\n');
    const note='Encaminhamento automático: '+label+'\nResponsável: '+attendant+'\nResumo: '+result.handoff.summary+'\nPedido em contexto: '+(order||'Nenhum item definido')+'\nOrçamento apresentado: '+(previousQuoteId||'Nenhum')+'\nPendência: '+result.memory.pending+'\nPróxima ação: '+result.memory.nextAction;
    if(queued&&!simulation){
      const now=Date.now(),noteId=firstId+'-handoff',owner=result.catalogContinuation?'ceci-catalog-queue':'';
      const eligible="id=? AND status='bot' AND assigned='' AND assigned_user_id='' AND claimed_at=0 AND NOT EXISTS(SELECT 1 FROM messages WHERE conversation_id=? AND rowid>? AND role='user' AND deleted_at=0 AND author_id!='whatsapp-social')";
      await db().batch([
        db().prepare("INSERT OR IGNORE INTO messages(id,conversation_id,role,body,status,created,author_id) SELECT ?,id,'note',?,'saved',?,? FROM conversations WHERE "+eligible).bind(noteId,note,now,owner,id,id,reply.target),
        db().prepare("UPDATE conversations SET status='human',updated=? WHERE "+eligible+" AND EXISTS(SELECT 1 FROM messages WHERE id=?)").bind(now,id,id,reply.target,noteId)
      ]);
    }else await addMessage(id,'note',note,'saved',firstId+'-handoff');
  }
  if(simulation)try{const {reconcilePlaygroundValidation}=await import('./playground-validation');await reconcilePlaygroundValidation(await config(),id);}catch{console.warn('playground_validation_evidence_pending');}
}
export async function sendWhatsapp(c:Record<string,any>,body:string){if(c.channel==='whatsapp_web'){const {send}=await import('./zapi');return send(c.phone,body);}if(runtime.WHATSAPP_WEBHOOK_PUBLIC!=='true')throw new Error('WhatsApp pendente de ativação do canal.');if(Date.now()-c.last_inbound>24*60*60*1000)throw new Error('Janela de atendimento encerrada. É necessário um modelo aprovado pela Meta.');const cfg=await config();const token=await secret('WHATSAPP_TOKEN');if(!token||!/^\d+$/.test(cfg.phoneId))throw new Error('Conecte o WhatsApp em Integrações.');const res=await fetch(`https://graph.facebook.com/${cfg.graphVersion}/${cfg.phoneId}/messages`,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',to:c.phone,type:'text',text:{body}}),signal:AbortSignal.timeout(20000)});if(!res.ok)throw new Error('A Meta não confirmou o envio. Confira a conexão antes de tentar novamente.');const result:any=await res.json();return result.messages?.[0]?.id;}
