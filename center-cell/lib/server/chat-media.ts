import {env} from 'cloudflare:workers';
import {Buffer} from 'node:buffer';
import * as core from './core';
import * as zapi from './zapi';
import type {AppUser} from './app-auth';
import {MAX_MEDIA_BYTES,MEDIA_CHUNK_BYTES,cleanFilename,classifyUpload,fileExtension,mimeExtension,mediaBody,parseMedia,type ChatMedia,type MediaKind} from '../chat-media';

type Row=Record<string,any>;
const bucket=()=>((env as unknown as {BUCKET?:R2Bucket}).BUCKET);
const fileKey=(id:string)=>'chat-media/'+id;
const partKey=(id:string,n:number)=>'chat-upload/'+id+'/'+n;
const sourceKey=(id:string)=>'media:source:'+id;
const safeId=(id:string)=>/^[a-zA-Z0-9_-]{1,160}$/.test(id);
export class MediaError extends Error{status:number;constructor(message:string,status=400){super(message);this.status=status;}}
const storage=()=>{const b=bucket();if(!b)throw new MediaError('O armazenamento de anexos está indisponível. Tente novamente.',503);return b;};
export function providerMediaUrl(value:unknown){try{const u=new URL(String(value||''));if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>6000)return '';const h=u.hostname.toLowerCase();return (/^f[0-9]+\.backblazeb2\.com$/.test(h)&&/^\/file\/temp-file-download\/instances\/[A-Za-z0-9_-]+\//.test(u.pathname))||/(^|\.)(z-api\.io|z-api\.com\.br)$/.test(h)||['storage.googleapis.com','firebasestorage.googleapis.com'].includes(h)||/^[a-z0-9.-]+\.storage\.googleapis\.com$/.test(h)||/^(?:[a-z0-9.-]+\.)?s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com$/.test(h)?u.href:'';}catch{return '';}}
const safeMime=(value:unknown)=>{const mime=String(value||'').toLowerCase().split(';')[0].trim();return ({'audio/opus':'audio/ogg','application/ogg':'audio/ogg','audio/x-wav':'audio/wav','audio/mp3':'audio/mpeg','audio/x-m4a':'audio/mp4','audio/x-flac':'audio/flac'} as Record<string,string>)[mime]||mime;};
const inlineMimes=new Set(['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime','audio/ogg','audio/mpeg','audio/mp4','audio/wav','audio/webm','audio/aac','audio/flac','application/pdf']);
const readableMime=(mime:string)=>inlineMimes.has(mime)?mime:'application/octet-stream';
function contentLooksValid(bytes:Uint8Array,mime:string){
 const a=bytes,ascii=(start:number,length:number)=>String.fromCharCode(...a.subarray(start,start+length));
 if(!a.length)return false;
 if(mime==='image/jpeg')return a[0]===255&&a[1]===216&&a[2]===255;
 if(mime==='image/png')return ascii(1,3)==='PNG'&&a[0]===137;
 if(mime==='image/gif')return ['GIF87a','GIF89a'].includes(ascii(0,6));
 if(mime==='image/webp')return ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP';
 if(mime==='audio/flac')return ascii(0,4)==='fLaC';
 if(mime==='audio/ogg')return ascii(0,4)==='OggS';
 if(mime==='audio/mpeg')return ascii(0,3)==='ID3'||a[0]===255&&(a[1]&224)===224;
 if(mime==='audio/wav')return ascii(0,4)==='RIFF'&&ascii(8,4)==='WAVE';
 if(mime==='audio/aac')return a[0]===255&&(a[1]&240)===240;
 if(mime==='audio/webm'||mime==='video/webm')return a[0]===0x1a&&a[1]===0x45&&a[2]===0xdf&&a[3]===0xa3;
 if(['video/mp4','video/quicktime','audio/mp4','image/heic','image/heif'].includes(mime))return ['ftyp','moov','mdat','wide'].includes(ascii(4,4));
 if(mime==='application/pdf')return ascii(0,5)==='%PDF-';
 if(mime.includes('openxmlformats')||mime.includes('opendocument')||mime==='application/zip')return ascii(0,2)==='PK';
 if(['application/msword','application/vnd.ms-excel','application/vnd.ms-powerpoint'].includes(mime))return a[0]===0xd0&&a[1]===0xcf&&a[2]===0x11&&a[3]===0xe0;
 if(mime==='text/plain'||mime==='text/csv')return !a.subarray(0,4096).includes(0);
 return mime==='application/octet-stream';
}
export async function boundedBody(input:Request|Response,limit:number){
 const length=Number(input.headers.get('content-length')||0);if(length>limit)throw new MediaError('O arquivo excede o limite de 16 MB.',413);
 const reader=input.body?.getReader();if(!reader)throw new MediaError('Arquivo vazio.');
 const chunks:Uint8Array[]=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){await reader.cancel();throw new MediaError('O arquivo excede o tamanho permitido.',413);}chunks.push(value);}}
 finally{reader.releaseLock();}
 if(!total)throw new MediaError('Arquivo vazio.');const bytes=new Uint8Array(total);let pos=0;for(const chunk of chunks){bytes.set(chunk,pos);pos+=chunk.byteLength;}return bytes;
}
export function inboundMedia(payload:Row):{media:ChatMedia;source:string}|null{
 const available:[string,MediaKind,string,string][]=[['image','image','imageUrl','image/jpeg'],['video','video','videoUrl','video/mp4'],['audio','audio','audioUrl','audio/ogg'],['document','document','documentUrl','application/octet-stream'],['sticker','sticker','stickerUrl','image/webp'],['gif','video','videoUrl','video/mp4'],['ptv','video','videoUrl','video/mp4']];
 for(const [field,kind,urlKey,fallback] of available){const v=payload[field];if(!v||typeof v!=='object'||Array.isArray(v))continue;
  const reported=safeMime(v.mimeType);let name=cleanFilename(v.fileName||v.title||({image:'Foto',video:'Vídeo',audio:'Áudio',document:'Documento',sticker:'Figurinha'}[kind]+'.'+mimeExtension(reported||fallback)));
  if(!fileExtension(name)&&mimeExtension(reported||fallback)!=='bin')name=cleanFilename(name+'.'+mimeExtension(reported||fallback));
  const guessed=classifyUpload(name,reported)?.mime;
  let mime=kind==='document'?(reported==='application/pdf'||guessed?guessed||reported:'application/octet-stream'):(inlineMimes.has(reported)?reported:fallback);
  if(kind!=='document'&&!(kind==='sticker'?mime.startsWith('image/'):mime.startsWith(kind+'/')))mime=fallback;
  const once=v.viewOnce===true||payload.viewOnce===true,source=once?'':providerMediaUrl(v[urlKey]||v.gifUrl||v.url);
  const caption=String(v.caption||payload.text?.message||'').trim().slice(0,4000),seconds=Math.max(0,Math.min(86400,Number(v.seconds)||0)),pages=Math.max(0,Math.min(100000,Number(v.pageCount)||0));
  return {source,media:{kind,name,mime,caption,size:0,state:source?'pending':'unavailable',...(seconds?{seconds}:{}),...(pages?{pages}:{}),...(source?{canRetry:true}:{detail:once?'Mídia de visualização única. Consulte no próprio WhatsApp.':'O WhatsApp não disponibilizou o arquivo para a central.'})}};
 }return null;
}
export async function rememberIncomingMedia(id:string,attachment:{media:ChatMedia;source:string}){
 if(attachment.source)await core.setting(sourceKey(id),{url:attachment.source,at:Date.now()});
 return attachment.media;
}
export async function archiveIncomingMedia(id:string,signal?:AbortSignal){
 if(!safeId(id))return false;
 const row=await core.one("SELECT media_data FROM messages WHERE id=? AND deleted_at=0",id),media=parseMedia(row?.media_data);if(!media||media.state==='ready')return media?.state==='ready';
 const source=await core.getSetting(sourceKey(id)),url=providerMediaUrl(source?.url);if(!url)return false;
 if(Date.now()-Number(source?.at||0)>30*86400000){await core.run('DELETE FROM settings WHERE key=?',sourceKey(id));await core.run('UPDATE messages SET media_data=? WHERE id=? AND deleted_at=0',JSON.stringify({...media,state:'unavailable',canRetry:false,detail:'O arquivo original expirou no WhatsApp.'}),id);return false;}
 const lease='media:archive:'+id,owner=crypto.randomUUID(),at=Date.now();
 const lock=await core.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE COALESCE(CAST(json_extract(settings.value,'$.expires') AS INTEGER),0)<?",lease,JSON.stringify({owner,expires:at+45000}),at);if(!lock.meta.changes)return false;
 try{
  const b=storage();
  const response=await fetch(url,{redirect:'manual',signal:AbortSignal.any([AbortSignal.timeout(18000),...(signal?[signal]:[])])});if(!response.ok)throw new MediaError('Arquivo indisponível na Z-API.',502);
  const bytes=await boundedBody(response,MAX_MEDIA_BYTES);
  const delivered=safeMime(response.headers.get('content-type'));let mime=media.mime;
  if(media.kind!=='document'&&delivered.startsWith(media.kind==='sticker'?'image/':media.kind+'/')&&inlineMimes.has(delivered))mime=delivered;
  if(media.kind==='document'&&delivered==='application/pdf')mime=delivered;
  if(!contentLooksValid(bytes,mime)&&media.kind!=='document'){const inferred=[...inlineMimes].filter(t=>t.startsWith(media.kind==='sticker'?'image/':media.kind+'/')).find(t=>contentLooksValid(bytes,t));if(inferred)mime=inferred;}
  if(!contentLooksValid(bytes,mime))throw new MediaError('O arquivo retornado não corresponde ao formato informado.');
  await b.put(fileKey(id),bytes,{httpMetadata:{contentType:readableMime(mime)}});
  const actual=media.kind==='audio'?{name:cleanFilename(media.name.replace(/\.[a-z0-9]{1,8}$/i,'')+'.'+mimeExtension(mime))}:{};
  const ready={...media,...actual,mime,size:bytes.byteLength,state:'ready',canRetry:false,detail:undefined};
  const result=await core.run('UPDATE messages SET media_data=? WHERE id=? AND deleted_at=0',JSON.stringify(ready),id);
  if(!result.meta.changes)await b.delete(fileKey(id));
  await core.run('DELETE FROM settings WHERE key=?',sourceKey(id));return !!result.meta.changes;
 }catch(error){const tooLarge=error instanceof MediaError&&error.status===413;
  await core.run('UPDATE messages SET media_data=? WHERE id=? AND deleted_at=0',JSON.stringify({...media,state:'unavailable',canRetry:!tooLarge,detail:tooLarge?'Arquivo acima de 16 MB. Consulte-o no WhatsApp.':'Não foi possível guardar o arquivo. Tente carregar novamente.'}),id);
  if(tooLarge)await core.run('DELETE FROM settings WHERE key=?',sourceKey(id));console.warn('chat_media_archive_pending',tooLarge?'size':'download');return false;
 }finally{await core.run("DELETE FROM settings WHERE key=? AND json_extract(value,'$.owner')=?",lease,owner);}
}
async function conversationAccess(user:AppUser,id:string,write=false){
 const c=await core.one("SELECT * FROM conversations WHERE id=? AND channel='whatsapp_web'",id);if(!c)throw new MediaError('Atendimento não encontrado.',404);
 const cfg=await core.config(),name=user.role==='admin'?user.displayName:cfg.team[Number(user.slot||0)-1];
 if(user.role!=='admin'&&!user.slot)throw new MediaError('Acesso não liberado.',403);
 const mine=c.assigned_user_id?c.assigned_user_id===user.id:!!c.assigned&&c.assigned===name;
 if(!cfg.sharedInbox&&user.role!=='admin'&&!mine)throw new MediaError('Atendimento não encontrado.',404);
 if(write&&(c.status!=='human'||(cfg.sharedInbox||user.role!=='admin')&&!mine))throw new MediaError('Assuma o atendimento antes de enviar anexos.',409);
 return c;
}
export async function readMessageMedia(user:AppUser,id:string){
 if(!safeId(id))throw new MediaError('Arquivo não encontrado.',404);
 const row=await core.one('SELECT id,conversation_id,media_data FROM messages WHERE id=? AND deleted_at=0',id);
 if(!row||!parseMedia(row.media_data))throw new MediaError('Arquivo não encontrado.',404);
 await conversationAccess(user,row.conversation_id);return {row,media:parseMedia(row.media_data)!};
}
export function mediaRange(header:string|null,size:number){
 if(!header)return null;const match=/^bytes=(\d*)-(\d*)$/.exec(header);if(!match||!match[1]&&!match[2])throw new MediaError('Intervalo inválido.',416);
 const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));const end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1;
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start)throw new MediaError('Intervalo inválido.',416);return {offset:start,length:end-start+1};
}
export async function serveMedia(user:AppUser,request:Request,id:string,download:boolean){
 const {media}=await readMessageMedia(user,id);if(media.state!=='ready')throw new MediaError('O arquivo ainda não está disponível.',404);
 const b=storage(),head=await b.head(fileKey(id));if(!head)throw new MediaError('Arquivo não encontrado no armazenamento.',404);
 let range;try{range=mediaRange(request.headers.get('range'),head.size);}catch{return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+head.size,'Cache-Control':'no-store'}});}
 const object=request.method==='HEAD'?null:await b.get(fileKey(id),range?{range}:undefined);if(request.method!=='HEAD'&&!object)throw new MediaError('Arquivo não encontrado.',404);
 const mime=readableMime(media.mime),disposition=download||media.kind==='document'&&mime!=='application/pdf'?'attachment':'inline';
 const headers=new Headers({'Content-Type':mime,'Content-Length':String(range?.length||head.size),'Content-Disposition':disposition+"; filename*=UTF-8''"+encodeURIComponent(cleanFilename(media.name)).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)),'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});
 if(range)headers.set('Content-Range',`bytes ${range.offset}-${range.offset+range.length-1}/${head.size}`);
 return new Response(object?.body||null,{status:range?206:200,headers});
}
export const readAudioFile=(id:string)=>readCustomerMediaFile(id,'audio');
export async function readCustomerMediaFile(id:string,kind:'audio'|'image',max=MAX_MEDIA_BYTES){
 if(!safeId(id))return null;
 const row=await core.one("SELECT media_data FROM messages WHERE id=? AND role='user' AND deleted_at=0",id),media=parseMedia(row?.media_data);
 if(!media||media.kind!==kind||media.state!=='ready'||media.size>max)return null;
 const object=await storage().get(fileKey(id));if(!object||object.size>max||object.size<=0)return null;
 return {media,bytes:await object.arrayBuffer()};
}
export async function cleanupUploadParts(id:string,size:number){const b=bucket();if(!b)return;const count=Math.ceil(size/MEDIA_CHUNK_BYTES);if(count>0&&count<=8)await b.delete(Array.from({length:count},(_,i)=>partKey(id,i)));}
export async function cleanupExpiredUploads(){
 if(!bucket())return;const rows=await core.all('SELECT id,size,state FROM media_uploads WHERE expires<? LIMIT 30',Date.now());
 for(const row of rows){try{await cleanupUploadParts(row.id,row.size);if(row.state==='sending'){await core.run("UPDATE messages SET status='unknown' WHERE id=? AND status='sending'",row.id);if(!await core.one('SELECT id FROM messages WHERE id=? AND deleted_at=0',row.id))await bucket()?.delete(fileKey(row.id));}await core.run('DELETE FROM media_uploads WHERE id=? AND expires<?',row.id,Date.now());}catch{console.warn('chat_media_cleanup_pending');}}
}
export async function deleteStoredMedia(ids:string[]){
 for(const id of ids){if(!safeId(id))continue;try{await bucket()?.delete(fileKey(id));await core.run('DELETE FROM settings WHERE key=?',sourceKey(id));}catch{console.warn('chat_media_delete_pending');}}
}
export async function beginUpload(user:AppUser,input:Row){
 storage();const id=String(input.id||''),conversationId=String(input.conversationId||''),size=Number(input.size),type=classifyUpload(String(input.name||''),String(input.mime||''));
 if(!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(id)||!type||!Number.isSafeInteger(size)||size<=0||size>MAX_MEDIA_BYTES)throw new MediaError('Selecione um arquivo válido de até 16 MB.');
 await conversationAccess(user,conversationId,true);if(!(await zapi.connection())?.connected)throw new MediaError('Conecte o WhatsApp antes de enviar anexos.',409);
 const caption=type.kind==='audio'?'':String(input.caption||'').trim().slice(0,1000),previous=await core.one('SELECT * FROM media_uploads WHERE id=?',id);
 if(previous){if(previous.owner_id!==user.id||previous.conversation_id!==conversationId||previous.name!==type.name||previous.mime!==type.mime||previous.size!==size||previous.caption!==caption||previous.state!=='uploading')throw new MediaError('Este envio já existe. Confira o histórico.',409);return {id,chunkBytes:MEDIA_CHUNK_BYTES};}
 if(await core.one('SELECT id FROM messages WHERE id=?',id))throw new MediaError('Este arquivo já foi registrado. Confira o histórico.',409);
 await cleanupExpiredUploads();const active=await core.one("SELECT COUNT(*) AS n FROM media_uploads WHERE owner_id=? AND state IN ('uploading','sending') AND expires>?",user.id,Date.now());if(Number(active?.n||0)>=4)throw new MediaError('Há outros anexos em preparação. Conclua ou cancele antes de continuar.',409);
 await core.run('INSERT INTO media_uploads(id,conversation_id,owner_id,name,mime,size,caption,state,created,expires) VALUES(?,?,?,?,?,?,?,\'uploading\',?,?)',id,conversationId,user.id,type.name,type.mime,size,caption,Date.now(),Date.now()+3600000);return {id,chunkBytes:MEDIA_CHUNK_BYTES};
}
async function getUpload(user:AppUser,id:string){const row=await core.one('SELECT * FROM media_uploads WHERE id=? AND owner_id=?',id,user.id);if(!row||row.expires<Date.now())throw new MediaError('Envio expirado ou não encontrado.',404);return row;}
export async function putUploadPart(user:AppUser,id:string,index:number,request:Request){
 const row=await getUpload(user,id);await conversationAccess(user,row.conversation_id,true);
 const count=Math.ceil(row.size/MEDIA_CHUNK_BYTES);if(row.state!=='uploading'||!Number.isInteger(index)||index<0||index>=count)throw new MediaError('Parte de arquivo inválida.',409);
 const expected=Math.min(MEDIA_CHUNK_BYTES,row.size-index*MEDIA_CHUNK_BYTES),bytes=await boundedBody(request,expected);if(bytes.length!==expected)throw new MediaError('O tamanho da parte não confere.');
 await storage().put(partKey(id,index),bytes);return {ok:true};
}
export async function cancelUpload(user:AppUser,id:string){const row=await getUpload(user,id);const changed=await core.run("UPDATE media_uploads SET state='canceled' WHERE id=? AND state='uploading'",id);if(changed.meta.changes)await cleanupUploadParts(id,row.size);return {ok:!!changed.meta.changes};}
// The automatic receipt uses the same private storage and PDF signature check as attachments.
export async function storeSalePdf(id:string,bytes:Uint8Array){
 if(!safeId(id)||bytes.byteLength>MAX_MEDIA_BYTES||!contentLooksValid(bytes,'application/pdf'))throw new MediaError('O arquivo não é um PDF válido.');
 await storage().put(fileKey(id),bytes,{httpMetadata:{contentType:'application/pdf'}});
}
export async function sendUpload(user:AppUser,id:string){
 const row=await getUpload(user,id);if(row.state==='sent')return {ok:true,id};if(row.state!=='uploading')throw new MediaError('O envio já foi iniciado. Confira o histórico antes de repetir.',409);
 const lockKey='inbox:lease:'+row.conversation_id,token=crypto.randomUUID(),now=Date.now();
 const lock=await core.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE COALESCE(CAST(json_extract(settings.value,'$.expires') AS INTEGER),0)<?",lockKey,JSON.stringify({token,expires:now+120000}),now);if(!lock.meta.changes)throw new MediaError('Há uma ação em andamento nesta conversa. Aguarde.',409);
 let started=false,recorded=false,confirmed=false;
 try{
  const c=await conversationAccess(user,row.conversation_id,true);if(!(await zapi.connection())?.connected)throw new MediaError('Conecte o WhatsApp antes de enviar anexos.',409);
  const b=storage(),type=classifyUpload(row.name,row.mime)!;
  if(await core.one('SELECT id FROM messages WHERE id=?',id))throw new MediaError('Este arquivo já foi registrado. Confira o histórico.',409);
  const claimed=await core.run("UPDATE media_uploads SET state='sending' WHERE id=? AND state='uploading'",id);if(!claimed.meta.changes)throw new MediaError('O envio já foi iniciado.',409);started=true;
  const bytes=new Uint8Array(Number(row.size));for(let index=0;index<Math.ceil(row.size/MEDIA_CHUNK_BYTES);index++){const part=await b.get(partKey(id,index));if(!part)throw new MediaError('O arquivo ainda não foi carregado por completo.',409);const data=new Uint8Array(await part.arrayBuffer());if(data.length!==Math.min(MEDIA_CHUNK_BYTES,row.size-index*MEDIA_CHUNK_BYTES))throw new MediaError('Tamanho do arquivo inválido.');bytes.set(data,index*MEDIA_CHUNK_BYTES);}
  if(!contentLooksValid(bytes,type.mime))throw new MediaError('O conteúdo do arquivo não corresponde à extensão.');
  await conversationAccess(user,row.conversation_id,true);
  const media:ChatMedia={kind:type.kind,name:type.name,mime:type.mime,size:row.size,caption:row.caption,state:'ready'};
  await b.put(fileKey(id),bytes,{httpMetadata:{contentType:readableMime(type.mime)}});
  // Persist the file before the request; a lost provider response is not retried.
  await core.addMessage(c.id,'agent',mediaBody(media),'sending',id,undefined,{id:user.id,name:user.displayName},undefined,media);recorded=true;
  const providerId=await zapi.sendMedia(c.phone,type.kind,type.extension,type.name,type.mime,Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength).toString('base64'),row.caption);confirmed=true;
  await core.run("UPDATE messages SET status='accepted' WHERE id=? AND deleted_at=0 AND status='sending'",id);
  await core.run("UPDATE media_uploads SET state='sent' WHERE id=?",id);await zapi.linkMessage(providerId,id);return {ok:true,id};
 }catch(error){if(started){if(!recorded)recorded=!!await core.one('SELECT id FROM messages WHERE id=?',id);if(recorded){await core.run("UPDATE messages SET status=? WHERE id=? AND status='sending'",confirmed?'accepted':'unknown',id);await core.run("UPDATE media_uploads SET state=? WHERE id=?",confirmed?'sent':'unknown',id);if(confirmed)return {ok:true,id};throw new MediaError('Envio não confirmado. Confira esta mensagem no WhatsApp antes de enviar novamente.',502);}else{await bucket()?.delete(fileKey(id));await core.run("UPDATE media_uploads SET state='uploading' WHERE id=? AND state='sending'",id);}}throw error;}
 finally{if(recorded)try{await cleanupUploadParts(id,row.size);}catch{console.warn('chat_media_cleanup_pending');}await core.run("DELETE FROM settings WHERE key=? AND json_extract(value,'$.token')=?",lockKey,token);}
}
