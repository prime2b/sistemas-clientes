import {Buffer} from 'node:buffer';
import * as core from './core';
import * as zapi from './zapi';
import {boundedBody,providerMediaUrl,storeSalePdf} from './chat-media';
import {ErpError,MercadoPhone,STORE_ID,normalizePhone,samePhone} from '../erp/mercadophone';
import {completedSaleAt,receiptAttachment,receiptAuthor,receiptCaption} from '../sale-receipts';
import {businessDay} from '../ceci-session-policy';
import {MAX_MEDIA_BYTES,mediaBody,type ChatMedia} from '../chat-media';

const configKey='erp:saleReceipts',attemptKey='erp:saleReceipts:status',leaseKey='erp:saleReceipts:lease';
const job=(id:number)=>'erp:receipt:'+STORE_ID+':'+id;
const maxAge=24*60*60_000;
const isId=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0;
type Mode={mode:'central'|'mercadophone';enabledAt:number;afterFileId:number;afterSaleId?:number;instance:string};
type ReviewStatus={checkedAt:number;sent:number;review:number;existing:number;found:number;problem?:string};
const author={...receiptAuthor,name:'MercadoPhone · Recibo de venda'};
export const saleReceiptSettings=async():Promise<Mode>=>await core.getSetting(configKey)||{mode:'mercadophone',enabledAt:0,afterFileId:0,instance:''};
export async function saleReceiptStatus(){
 const cfg=await saleReceiptSettings(),last=await core.getSetting(attemptKey);
 return {mode:cfg.mode,enabledAt:cfg.enabledAt,last};
}
const erp=async(signal:AbortSignal)=>{
 const service=new MercadoPhone(await core.secret('MERCADOPHONE_API_KEY'));await service.connect(signal);return service;
};
export async function checkSaleReceipts(){
 const signal=AbortSignal.timeout(12_000);
 const client=await erp(signal),listing=await client.saleFiles(1,100,signal);
 return {listed:listing.items.length,ready:listing.items.filter(receiptAttachment).length,checkedAt:Date.now()};
}
export async function setSaleReceipts(mode:Mode['mode'],confirmed:boolean){
 if(mode==='mercadophone'){await core.setting(configKey,{mode,enabledAt:0,afterFileId:0,instance:''});return saleReceiptStatus();}
 if(!confirmed)throw new Error('Confirme que o envio automático foi desligado no MercadoPhone antes de ativar o envio pela central.');
 const connection=await zapi.connection(),instance=await zapi.instanceId();
 if(!instance||!connection?.connected||connection.instanceId!==instance)throw new Error('Conecte o WhatsApp da loja antes de ativar o envio de recibos.');
 const prior=await saleReceiptSettings();if(prior.mode==='central'&&prior.instance===instance)return saleReceiptStatus();
 const signal=AbortSignal.timeout(12_000);const client=await erp(signal),[page,lastSale]=await Promise.all([client.saleFiles(1,100,signal),client.latestSale(signal)]);
 const afterSaleId=Number(lastSale.items[0]?.id||0);
 if(lastSale.total>0&&!isId(afterSaleId))throw new Error('Não consegui confirmar a última venda do MercadoPhone. Nenhum envio foi ativado.');
 const ids=page.items.map(f=>Number(f.id));if(ids.some(id=>!isId(id))||ids.some((id,i)=>i>0&&ids[i-1]<id)||(!ids.length&&page.total>0))throw new Error('Não consegui confirmar o ponto inicial dos arquivos no MercadoPhone. Nenhum envio foi ativado.');
 // Start from the current ERP file boundary. Never replay a store's history.
 await core.setting(configKey,{mode,enabledAt:Date.now(),afterFileId:ids[0]||0,afterSaleId,instance});
 await core.setting(attemptKey,null);
 return saleReceiptStatus();
}
function officialPdfUrl(raw:string){
 try{
   const url=new URL(raw);
   if(url.protocol!=='https:'||url.username||url.password||url.port||raw.length>6000)return '';
   const local=/(^|\.)(mercadophone\.tech|mercadophone\.app\.br|mercadophone\.ia\.br)$/.test(url.hostname);
   return local?url.href:providerMediaUrl(raw);
 }catch{return '';}
}
function whatsappPhone(raw:unknown){
 const digits=normalizePhone(raw);
 if(/^[1-9][0-9][2-9]\d{7,8}$/.test(digits))return '55'+digits;
 return /^55[1-9][0-9][2-9]\d{7,8}$/.test(digits)?digits:'';
}
const alreadyInChat=async(chat:string,saleId:number)=>core.one(
 "SELECT id FROM messages WHERE conversation_id=? AND role='agent' AND CASE WHEN json_valid(media_data) THEN CAST(json_extract(media_data,'$.saleReceiptId') AS INTEGER) END=? LIMIT 1",chat,saleId);
const configMatches=async(cfg:Mode)=>{const live=await saleReceiptSettings();return live.mode==='central'&&live.enabledAt===cfg.enabledAt&&live.instance===cfg.instance&&await zapi.instanceId()===cfg.instance;};
function isNewCompletedSale(sale:Record<string,unknown>,id:number,customerId:number,cfg:Mode){
 const date=String(sale.dataVenda||'').trim(),at=completedSaleAt(date),day=businessDay(Date.now());
 const state=String(sale.status||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
 if(sale.id!==id||sale.clienteId!==customerId||state!=='concluido')return false;
 if(Number.isFinite(at)&&at>=cfg.enabledAt&&at<=Date.now()+60_000&&Date.now()-at<=maxAge)return true;
 // The API also accepts date-only sales. The initial sales ID boundary and
 // the initial attachment boundary together can prove these are new records.
 return typeof cfg.afterSaleId==='number'&&id>cfg.afterSaleId&&date.slice(0,10)===day&&day>=businessDay(cfg.enabledAt)&&
   (/^\d{4}-\d{2}-\d{2}$/.test(date)||/^[\d-]{10}[ T]00:00(?::00(?:\.0+)?)?$/.test(date));
}
async function deliver(client:MercadoPhone,f:NonNullable<ReturnType<typeof receiptAttachment>>,cfg:Mode,signal:AbortSignal):Promise<'sent'|'review'|'existing'>{
 if(await core.getSetting(job(f.saleId)))return 'existing';
 const sale=await client.saleDetail(f.saleId,signal),customerId=sale.clienteId;
 if(!isId(customerId)||!isNewCompletedSale(sale,f.saleId,customerId,cfg))return 'review';
 const customer=await client.customerDetail(customerId,signal),phone=whatsappPhone(customer.telefone);
 if(customer.id!==customerId||!phone)return 'review';
 const candidates=await core.all("SELECT id,phone,customer_id,customer_status,last_inbound FROM conversations WHERE channel='whatsapp_web' AND phone IN (?,?) AND last_inbound>=? LIMIT 2",phone,phone.slice(2),Date.now()-maxAge);
 if(candidates.length!==1)return 'review';
 const c=candidates[0];
 if(c.customer_status!=='verified'||c.customer_id!==customerId||!samePhone(c.phone,phone))return 'review';
 if(await alreadyInChat(c.id,f.saleId)){
   await core.run('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)',job(f.saleId),JSON.stringify({state:'existing',at:Date.now()}));return 'existing';
 }
 const url=officialPdfUrl(f.url);if(!url)return 'review';
 const upstream=await fetch(url,{redirect:'manual',signal:AbortSignal.any([signal,AbortSignal.timeout(7000)])});
 if(!upstream.ok)return 'review';
 const bytes=await boundedBody(upstream,MAX_MEDIA_BYTES);
 // Recheck buyer identity and the currently configured WhatsApp just before dispatch.
 const latest=await core.one("SELECT phone,customer_status,customer_id,last_inbound FROM conversations WHERE id=? AND channel='whatsapp_web'",c.id);
 if(!latest||latest.customer_id!==customerId||latest.customer_status!=='verified'||!samePhone(latest.phone,phone)||Date.now()-Number(latest.last_inbound)>maxAge||!await configMatches(cfg)||!(await zapi.connection())?.connected)return 'review';
 if(await alreadyInChat(c.id,f.saleId))return 'existing';
 if(!isNewCompletedSale(await client.saleDetail(f.saleId,signal),f.saleId,customerId,cfg))return 'review';
 const messageId='receipt-'+STORE_ID+'-'+f.saleId,media:ChatMedia={kind:'document',mime:'application/pdf',name:'compra'+f.saleId+'.pdf',size:bytes.byteLength,caption:receiptCaption,state:'ready',saleReceiptId:f.saleId};
 await storeSalePdf(messageId,bytes);
 const reserve=await core.run('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)',job(f.saleId),JSON.stringify({state:'attempting',at:Date.now(),messageId}));
 if(!reserve.meta.changes)return 'existing';
 try{
   await core.addMessage(c.id,'agent',mediaBody(media),'sending',messageId,undefined,author,undefined,media);
   // A native receipt may have arrived while fetching the original PDF.
   if(await core.one("SELECT id FROM messages WHERE conversation_id=? AND id<>? AND role='agent' AND CASE WHEN json_valid(media_data) THEN CAST(json_extract(media_data,'$.saleReceiptId') AS INTEGER) END=? LIMIT 1",c.id,messageId,f.saleId)){
     await core.run("UPDATE messages SET deleted_at=?,body='',media_data='' WHERE id=?",Date.now(),messageId);
     await core.setting(job(f.saleId),{state:'existing',at:Date.now()});return 'existing';
   }
   if(!await configMatches(cfg)){
     await core.run("UPDATE messages SET deleted_at=?,body='',media_data='' WHERE id=?",Date.now(),messageId);
     await core.run('DELETE FROM settings WHERE key=?',job(f.saleId));return 'review';
   }
   const providerId=await zapi.sendMedia(phone,'document','pdf',media.name,media.mime,Buffer.from(bytes).toString('base64'),media.caption);
   await core.run("UPDATE messages SET status='accepted' WHERE id=? AND status='sending'",messageId);
   await core.setting(job(f.saleId),{state:'sent',at:Date.now(),messageId});
   await zapi.linkMessage(providerId,messageId);return 'sent';
 }catch{
   await core.run("UPDATE messages SET status='unknown' WHERE id=? AND status='sending'",messageId);
   // Transport loss is ambiguous. Do not issue a second send.
   await core.setting(job(f.saleId),{state:'unknown',at:Date.now(),messageId});return 'review';
 }
}
export async function runSaleReceipts(){
 const cfg=await saleReceiptSettings();
 if(cfg.mode!=='central'||!cfg.enabledAt)return;
 const token=crypto.randomUUID(),now=Date.now();
 const lock=await core.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE COALESCE(json_extract(settings.value,'$.until'),0)<?",leaseKey,JSON.stringify({token,until:now+210_000}),now);
 if(!lock.meta.changes)return;
 const status:ReviewStatus={checkedAt:now,sent:0,review:0,existing:0,found:0};
 const signal=AbortSignal.timeout(70_000);
 try{
  if(!await configMatches(cfg)||!(await zapi.connection())?.connected){status.problem='WhatsApp desconectado ou instância alterada.';return;}
  const client=await erp(signal),files=new Map<number,NonNullable<ReturnType<typeof receiptAttachment>>>();
  for(let page=1;page<=4;page++){
    const result=await client.saleFiles(page,100,signal);
    for(const raw of result.items){const receipt=receiptAttachment(raw);if(receipt&&receipt.fileId>cfg.afterFileId&&!files.has(receipt.saleId))files.set(receipt.saleId,receipt);}
    if(result.items.length<100||result.items.some(r=>Number(r.id)<=cfg.afterFileId))break;
    if(page===4)status.problem='A lista de arquivos recentes atingiu o limite da verificação.';
  }
  status.found=files.size;
  for(const f of [...files.values()].sort((a,b)=>a.fileId-b.fileId)){
    if(signal.aborted){status.problem='A verificação continua no próximo ciclo.';break;}
    try{const outcome=await deliver(client,f,cfg,signal);status[outcome]++;}
    catch(error){status.review++;if(error instanceof ErpError&&[401,403,429].includes(error.status||0)){status.problem='MercadoPhone indisponível para esta consulta.';break;}}
  }
 }catch{status.problem='Não foi possível verificar os arquivos do MercadoPhone.';}
 finally{
  try{if(await configMatches(cfg))await core.setting(attemptKey,status);}
  finally{await core.run("DELETE FROM settings WHERE key=? AND json_extract(value,'$.token')=?",leaseKey,token);}
 }
}
