/** Real webhook, attachment HTTP routes and D1/R2/provider fixtures. No live messages. */
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {fileURLToPath} from 'node:url';
registerHooks({resolve(s,c,next){if(s==='next/headers')return {url:'data:text/javascript,export const headers=async()=>new Headers()',shortCircuit:true};if(s==='cloudflare:workers')return {url:'data:text/javascript,export const env=globalThis.__mediaFixture;export const waitUntil=p=>globalThis.__mediaTasks.push(p)',shortCircuit:true};if(s.startsWith('.')&&c.parentURL?.startsWith('file:')){const u=new URL(s,c.parentURL);if(!/\.[a-z]+$/i.test(u.pathname)&&existsSync(fileURLToPath(u)+'.ts'))return next(u.href+'.ts',c);}return next(s,c);}});
const sql=new DatabaseSync(':memory:');for(const f of readdirSync(new URL('../drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new URL('../drizzle/'+f,import.meta.url),'utf8'));
class Statement{constructor(q,args=[]){this.q=q;this.args=args;}bind(...args){return new Statement(this.q,args);}async all(){return {results:sql.prepare(this.q).all(...this.args)}}async first(){return sql.prepare(this.q).get(...this.args)||null}async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.args).changes)}}}}
const DB={prepare:q=>new Statement(q),batch:async ss=>{sql.exec('BEGIN');try{const out=[];for(const s of ss)out.push(await s.run());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const objects=new Map(),BUCKET={put:async(key,value)=>{objects.set(key,new Uint8Array(value).slice());return {size:value.byteLength}},head:async key=>objects.has(key)?{size:objects.get(key).byteLength}:null,get:async(key,options)=>{let bytes=objects.get(key);if(!bytes)return null;if(options?.range)bytes=bytes.slice(options.range.offset,options.range.offset+options.range.length);return {size:bytes.byteLength,body:new Response(bytes).body,arrayBuffer:async()=>bytes.slice().buffer}},delete:async keys=>{for(const k of Array.isArray(keys)?keys:[keys])objects.delete(k);}};
const instance='AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',phone='5517999991111';globalThis.__mediaTasks=[];globalThis.__mediaFixture={DB,BUCKET,ZAPI_INSTANCE_ID:instance,ZAPI_INSTANCE_TOKEN:'fixture-instance-token',ZAPI_CLIENT_TOKEN:'fixture-client-token',ZAPI_WEBHOOK_SECRET:'fixture-callback-secret',OPENAI_API_KEY:'fixture-key',MERCADOPHONE_API_KEY:'fixture-erp'};
const core=await import('../lib/server/core.ts'),auth=await import('../lib/server/app-auth.ts'),zapi=await import('../lib/server/zapi.ts'),server=await import('../lib/server/chat-media.ts'),{MEDIA_CHUNK_BYTES,MAX_MEDIA_BYTES,parseMedia}=await import('../lib/chat-media.ts');
const compiled=process.env.MEDIA_COMPILED==='1';async function getRoute(src,marker){if(!compiled)return import(src);const files=readdirSync(new URL('../dist/server/_next/static/',import.meta.url));const route=files.find(n=>n.endsWith('.js')&&readFileSync(new URL('../dist/server/_next/static/'+n,import.meta.url),'utf8').includes(marker));assert.ok(route,'compiled route '+marker);return import(new URL('../dist/server/_next/static/'+route,import.meta.url));}
const hooks=await getRoute('../app/api/z-api/events/route.ts','zapi_webhook_processing_failed'),api=await getRoute('../app/api/chat-media/route.ts','Entre na sua conta para acessar os anexos.'),manage=await import('../app/api/manage/route.ts');
const enc=s=>new TextEncoder().encode(s),bytes={png:new Uint8Array([137,80,78,71,13,10,26,10,0,1]),ogg:new Uint8Array(Buffer.from('T2dnUwACAAAAAAAAAACwyYdPAAAAAK8PkGMBE09wdXNIZWFkAQE4AYA+AAAAAABPZ2dTAAAAAAAAAAAAALDJh08BAAAAxYjF4QE9T3B1c1RhZ3MMAAAATGF2ZjYxLjcuMTAzAQAAAB0AAABlbmNvZGVyPUxhdmM2MS4xOS4xMDEgbGlib3B1c09nZ1MABLgmAAAAAAAAsMmHTwIAAABQazfZCzQrMSYwLjIsKCQTSIJbXWxWt/QAAY/2l2JshmNlzSJ4ADJCU4OYG6Pb4n+pdfPHlJgCjGEFHKpp/LhW8afCEUikiFesmIUDXAWnVKSjq4xv4XfzQjUQiFE8iJkOeNYMoLCbFH5r3W4iCkBInBtSU6pIfJbTMIhsE9ISTUDGtz1HB2w1luwQ9Nxyz07gjbXxV3kVyf/YGlAwmVjNSJwbUlbOIil/CN/QRY7V+CT34Ibip8ymB6iatiKtCmD34AmH8OBInBtRtBy/pnTGSpbGFS0fwhdKesZHsf7AqeLGTeJY4Xium+qVHD0ArynGlVfhzKdInBtSVs4iAaCK+632yKIT9IMYQMWzqo/xajUZ5USdcYq2B0BtYapmPURoc1uASJwbUbQcv6i3+skXSL4zCG4kUrQP+7hvSJ3MTCCBOkCXmiXzbuw9kAERtjOoJP0L+FBInBtSVs4jdns7OUrKTUKnOf/QQdo3xJn2ftUVijm4gYuFk9BIK1vEh2FnqUicG1JWzh/qEUaNLefZQiW7PgRJlz4q+tSvb9Kh6t9xyvvkCwXmo4JInEEAVbZTMQUGhwVtWPF4SIRczPSlUsDhwJiuZmTsE2dFtBBIBhnl8BHm3hkUMctySIOOL+Kw','base64')),mp4:new Uint8Array([0,0,0,24,...enc('ftypmp42'),1,2,3]),pdf:enc('%PDF-1.7\nfixture\n%%EOF'),webp:enc('RIFF1234WEBPfixture')};
const types={png:'image/png',ogg:'audio/ogg',mp4:'video/mp4',pdf:'application/pdf',webp:'image/webp'};let outbound=[],reads=0,failDownload=false,failSend=false,transcriptions=0,transcriptText='Preciso de uma tela',transcriptFailure=false,modelInputs=[];
const catalog=[{id:201,nome:'TELA IPHONE 12 INCELL',quantidade:7,valorVenda:89.90,excluido:0,snExibirCatalogo:1,snPeca:1,produtoDisponibilidadeId:1},{id:202,nome:'TELA IPHONE 12 OLED',quantidade:9,valorVenda:129.90,excluido:0,snExibirCatalogo:1,snPeca:1,produtoDisponibilidadeId:1}];
globalThis.fetch=async(input,init={})=>{const u=new URL(String(input));if(u.hostname==='storage.googleapis.com'||u.hostname==='f004.backblazeb2.com'){reads++;const ext=u.pathname.split('.').at(-1);if(failDownload)return new Response('Unavailable',{status:503});assert.ok(bytes[ext]);return new Response(bytes[ext],{headers:{'content-type':types[ext]}});}if(u.hostname==='api.z-api.io'){assert.equal(init.headers['Client-Token'],'fixture-client-token');if(u.pathname.includes('/update-'))return Response.json({value:true});assert.match(u.pathname,/\/token\/fixture-instance-token\/send-/);const p=JSON.parse(init.body);outbound.push({path:u.pathname.split('/token/fixture-instance-token')[1],payload:p});if(failSend)throw new Error('uncertain transport');return Response.json({messageId:'provider-'+outbound.length});}if(u.hostname==='api.openai.com'&&u.pathname==='/v1/audio/transcriptions'){transcriptions++;assert.equal(init.headers.Authorization,'Bearer fixture-key');assert.equal(init.body.get('model'),'gpt-transcribe');const file=init.body.get('file');assert.equal(file.name,'audio.ogg');assert.equal(file.type,'audio/ogg');assert.deepEqual(new Uint8Array(await file.arrayBuffer()),bytes.ogg);if(transcriptFailure)return Response.json({error:{code:'invalid_audio'}},{status:400});return Response.json({text:transcriptText});}if(u.hostname==='api.openai.com'&&u.pathname==='/v1/responses'){const payload=JSON.parse(init.body);modelInputs.push(payload);assert.equal(payload.model,'gpt-5.6-terra');return Response.json({output:[{type:'function_call',name:'responder_cliente',call_id:crypto.randomUUID(),arguments:JSON.stringify({texto:'Qual é o modelo do aparelho?',proximoPasso:'',contexto:{fatos:[],pendencia:'Modelo',proximaAcao:'Consultar catálogo'}})}],usage:{input_tokens:100,output_tokens:40}});}if(u.hostname==='platform.mercadophone.tech'){if(u.pathname.endsWith('/stores'))return Response.json({stores:[{system_unit_id:4046,name:'Fixture'}]});if(u.pathname.endsWith('/inventory'))return Response.json({items:catalog.filter(p=>p.id===Number(u.searchParams.get('codigoProduto'))),total:1,page:1,limit:100});if(u.pathname.endsWith('/customers'))return Response.json({items:[],total:0,page:1,limit:100});}throw new Error('Unexpected provider request: '+u.hostname);};
await core.setting('ceci:sessionPolicy',{mode:'legacy',updatedAt:Date.now()});
await core.setting('holiday:window',{id:'test-normal-operation',enabled:false,startsAt:0,endsAt:1,message:'Fixture'});
await core.setting('config',{...core.defaults,sharedInbox:true,enabled:true,whatsappMode:'web'});await core.setting('ceci:manualPause',false);await core.setting('check:whatsappWeb',{provider:'zapi',instanceId:instance,connected:true,state:'connected',at:Date.now()});await core.setting('zapi:inboxBoundary',{instance,epoch:Date.now()-1000,ready:true});
await core.run('DELETE FROM app_sessions');await core.run('DELETE FROM app_users');
for(const [id,role,slot,name] of [['owner','admin',null,'Admin'],['a1','attendant',1,'Atendente 1'],['a2','attendant',2,'Atendente 2']])await core.run('INSERT INTO app_users(id,role,slot,username,email,display_name,password_hash,salt,created,updated,must_change_password) VALUES(?,?,?,?,?,?,?,?,?,?,0)',id,role,slot,id,id+'@example.test',name,'fixture','fixture',Date.now(),Date.now());
const cookie={};for(const id of ['owner','a1','a2'])cookie[id]='__Host-cc_session='+await auth.createSession(id);
const req=(method,query,who='a1',body,extra={})=>new Request('https://fixture.test/api/chat-media'+query,{method,headers:{cookie:cookie[who]||'',origin:'https://fixture.test',...extra},...(body!==undefined?{body}:{})});
const event=async(extra)=>{const r=await hooks.POST(new Request('https://fixture.test/api/z-api/events?key=fixture-callback-secret',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'ReceivedCallback',instanceId:instance,phone,fromMe:false,fromApi:false,momment:Date.now(),messageId:crypto.randomUUID(),...extra})}));assert.equal(r.status,200);await Promise.all(globalThis.__mediaTasks.splice(0));};
const payloads=[{image:{imageUrl:'https://storage.googleapis.com/fixture/a.png',mimeType:'image/png',caption:'Foto da peça'}},{audio:{audioUrl:'https://f004.backblazeb2.com/file/temp-file-download/instances/fixture-instance/a.ogg',mimeType:'audio/ogg; codecs=opus',seconds:4}},{video:{videoUrl:'https://storage.googleapis.com/fixture/a.mp4',mimeType:'video/mp4',caption:'Vídeo do aparelho'}},{document:{documentUrl:'https://storage.googleapis.com/fixture/a.pdf',mimeType:'application/pdf',fileName:'Comprovante.pdf',pageCount:1}},{sticker:{stickerUrl:'https://storage.googleapis.com/fixture/a.webp',mimeType:'image/webp'}}];
for(const [index,p] of payloads.entries())await event({...p,messageId:'media-'+index});await event({...payloads[0],messageId:'media-0'});
const c=await core.one('SELECT * FROM conversations WHERE phone=?',phone);assert.equal(c.status,'human');assert.equal(reads,5);assert.equal(outbound.length,0);
const rows=await core.all("SELECT * FROM messages WHERE conversation_id=? AND role='user' ORDER BY rowid",c.id);assert.equal(rows.length,5);assert.deepEqual(rows.map(m=>parseMedia(m.media_data).kind),['image','audio','video','document','sticker']);assert.ok(rows.every(m=>parseMedia(m.media_data).state==='ready'));assert.equal(parseMedia(rows[0].media_data).caption,'Foto da peça');assert.ok(!JSON.stringify(rows).includes('storage.googleapis.com'));assert.ok(!JSON.stringify(rows).includes('backblazeb2.com'));const sound=await api.GET(req('GET','?id='+rows[1].id,'a2',undefined,{range:'bytes=0-31'}));assert.equal(sound.status,206);assert.equal(sound.headers.get('content-type'),'audio/ogg');assert.deepEqual(new Uint8Array(await sound.arrayBuffer()),bytes.ogg.slice(0,32));assert.match(sound.headers.get('content-disposition'),/^inline/);assert.equal(objects.size,5);
const mediaId=rows[3].id;assert.equal((await api.GET(req('GET','?id='+mediaId,'no-user'))).status,401);const response=await api.GET(req('GET','?id='+mediaId,'a2'));assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'application/pdf');assert.match(response.headers.get('content-disposition'),/^inline/);assert.equal(response.headers.get('cache-control'),'private, no-store');assert.deepEqual(new Uint8Array(await response.arrayBuffer()),bytes.pdf);
const partial=await api.GET(req('GET','?id='+rows[2].id,'a1',undefined,{range:'bytes=4-7'}));assert.equal(partial.status,206);assert.equal(partial.headers.get('content-range'),`bytes 4-7/${bytes.mp4.length}`);assert.deepEqual(new Uint8Array(await partial.arrayBuffer()),bytes.mp4.slice(4,8));assert.equal((await api.GET(req('GET','?id='+rows[2].id,'a1',undefined,{range:'bytes=9999-'}))).status,416);assert.match((await api.GET(req('GET','?id='+mediaId+'&download=1','a2'))).headers.get('content-disposition'),/^attachment/);
console.log('PASS inbound: actual callback archives five types, keeps caption and bytes private, deduplicates, routes media to human, supports authenticated download and video range requests');
await event({fromMe:true,fromApi:false,messageId:'external-store',document:payloads[3].document});assert.equal((await core.one("SELECT COUNT(*) AS n FROM messages WHERE role='agent' AND media_data!=''")).n,1);
await event({messageId:'once',image:{...payloads[0].image,viewOnce:true}});await event({messageId:'unsafe',image:{...payloads[0].image,imageUrl:'https://127.0.0.1/secret.png'}});assert.equal(reads,6);assert.equal((await core.all("SELECT media_data FROM messages WHERE media_data!=''")).filter(r=>parseMedia(r.media_data).state==='unavailable').length,2);
failDownload=true;await event({messageId:'retry',...payloads[0]});const failed=await core.one("SELECT id,media_data FROM messages WHERE media_data LIKE '%Tente carregar novamente%' LIMIT 1");assert.ok(failed);failDownload=false;assert.equal((await (await api.POST(req('POST','?action=retry&id='+failed.id))).json()).ok,true);assert.equal(parseMedia((await core.one('SELECT media_data FROM messages WHERE id=?',failed.id)).media_data).state,'ready');
console.log('PASS media safety: manual device reply, one-time media not archived, unsafe URL not fetched, transient download recovered without chat replay');
await core.run("UPDATE conversations SET status='human',assigned='Atendente 1',assigned_user_id='a1' WHERE id=?",c.id);
const begin=(id,name,mime,size,who='a1',extra={})=>api.POST(req('POST','?action=begin',who,JSON.stringify({id,conversationId:c.id,name,mime,size,caption:'Comprovante do pedido'}),{'content-type':'application/json',...extra}));
assert.equal((await begin(crypto.randomUUID(),'x.pdf','application/pdf',bytes.pdf.length,'a2')).status,409);assert.equal((await begin(crypto.randomUUID(),'x.pdf','application/pdf',bytes.pdf.length,'a1',{origin:'https://evil.test'})).status,403);assert.equal((await begin(crypto.randomUUID(),'x.pdf','application/pdf',MAX_MEDIA_BYTES+1)).status,400);assert.equal((await begin(crypto.randomUUID(),'x.html','text/html',10)).status,400);
async function upload(name,mime,data){const id=crypto.randomUUID();assert.equal((await begin(id,name,mime,data.length)).status,200);for(let n=0;n<Math.ceil(data.length/MEDIA_CHUNK_BYTES);n++){assert.equal((await api.PUT(req('PUT','?id='+id+'&part='+n,'a1',data.slice(n*MEDIA_CHUNK_BYTES,(n+1)*MEDIA_CHUNK_BYTES)))).status,200);}return id;}
// Ensure the request body remains below the Netlify binary payload ceiling.
const big=new Uint8Array(MEDIA_CHUNK_BYTES+20);big.set(bytes.pdf);const doc=await upload('Comprovante.pdf','application/pdf',big);assert.equal((await api.POST(req('POST','?action=send&id='+doc,'a2'))).status,404);assert.equal((await api.POST(req('POST','?action=send&id='+doc))).status,200);assert.equal((await api.POST(req('POST','?action=send&id='+doc))).status,200);assert.equal(outbound.length,1);assert.equal(outbound[0].path,'/send-document/pdf');assert.equal(outbound[0].payload.fileName,'Comprovante.pdf');assert.equal(outbound[0].payload.phone,phone);assert.deepEqual(new Uint8Array(Buffer.from(outbound[0].payload.document.split(',')[1],'base64')),big);assert.equal((await core.one('SELECT status FROM messages WHERE id=?',doc)).status,'accepted');assert.equal(objects.has('chat-upload/'+doc+'/0'),false);assert.equal(objects.has('chat-media/'+doc),true);
for(const [name,mime,data,path,field] of [['foto.png','image/png',bytes.png,'/send-image','image'],['audio.ogg','audio/ogg',bytes.ogg,'/send-audio','audio'],['video.mp4','video/mp4',bytes.mp4,'/send-video','video']]){const id=await upload(name,mime,data);assert.equal((await api.POST(req('POST','?action=send&id='+id))).status,200);assert.equal(outbound.at(-1).path,path);assert.deepEqual(new Uint8Array(Buffer.from(outbound.at(-1).payload[field].split(',')[1],'base64')),data);if(field==='audio'){assert.equal(outbound.at(-1).payload.waveform,true);assert.equal(outbound.at(-1).payload.viewOnce,false);assert.equal(outbound.at(-1).payload.async,false);assert.match(outbound.at(-1).payload.audio,/^data:audio\/ogg;base64,/);}}
await zapi.receipt('provider-1','READ');assert.equal((await core.one('SELECT status FROM messages WHERE id=?',doc)).status,'read');assert.equal((await begin(doc,'Comprovante.pdf','application/pdf',big.length)).status,409);
const mismatch=await upload('falso.pdf','application/pdf',enc('<html>fake</html>'));const previous=outbound.length;assert.equal((await api.POST(req('POST','?action=send&id='+mismatch))).status,400);assert.equal(outbound.length,previous);
const lost=await upload('foto.png','image/png',bytes.png);failSend=true;assert.equal((await api.POST(req('POST','?action=send&id='+lost))).status,502);assert.equal((await core.one('SELECT status FROM messages WHERE id=?',lost)).status,'unknown');failSend=false;assert.equal((await api.POST(req('POST','?action=send&id='+lost))).status,409);assert.equal(outbound.length,previous+1);
console.log('PASS outbound: chunked PDF >2 MB, exact bytes, image/audio/video endpoints, owner checks, idempotency, receipts, validation and unknown-send protection');
const removed=await manage.POST(new Request('https://fixture.test/api/manage',{method:'POST',headers:{cookie:cookie.a1,origin:'https://fixture.test','Content-Type':'application/json'},body:JSON.stringify({action:'deleteMessage',id:c.id,messageId:doc})}));assert.equal(removed.status,200);assert.equal((await api.GET(req('GET','?id='+doc))).status,404);assert.equal(objects.has('chat-media/'+doc),false);
await core.setting('config',{...await core.config(),sharedInbox:false});assert.equal((await api.GET(req('GET','?id='+mediaId,'a2'))).status,404);assert.equal((await api.GET(req('GET','?id='+mediaId,'a1'))).status,200);
const canceled=await upload('cancelado.pdf','application/pdf',bytes.pdf);assert.equal((await api.POST(req('POST','?action=cancel&id='+canceled))).status,200);assert.equal(objects.has('chat-upload/'+canceled+'/0'),false);assert.equal((await api.POST(req('POST','?action=send&id='+canceled))).status,409);
console.log('PASS lifecycle: delete removes private file, legacy access remains scoped, cancel prevents unintended send');
// The real receiver, R2 download, transcriber, conversation engine, catalog
// search, send and handoff use isolated fixtures (no live customer messages).
await core.setting('config',{...await core.config(),sharedInbox:true,enabled:true,flowMode:'catalog_handoff'});await zapi.setup();
for(const p of catalog)await core.run('INSERT INTO products(id,name,search,category,data,synced) VALUES(?,?,?,?,?,?)',p.id,p.nome,p.nome.toLowerCase(),'Peças',JSON.stringify(p),Date.now());
const audioPayload=payloads[1].audio,newPhone='5517999983333';let sendBefore=outbound.length;
const currentBoundary=await core.getSetting('zapi:inboxBoundary');await core.setting('zapi:inboxBoundary',{...currentBoundary,ready:false});
await event({phone:newPhone,messageId:'voice-first',audio:audioPayload});const voiceChat=await core.one('SELECT * FROM conversations WHERE phone=?',newPhone);const voice=await core.one("SELECT * FROM messages WHERE conversation_id=? AND role='user'",voiceChat.id);assert.equal(voice.body,'Preciso de uma tela');assert.equal(parseMedia(voice.media_data).transcriptionState,'ready');assert.equal(parseMedia(voice.media_data).state,'ready');assert.equal(transcriptions,1);assert.equal(outbound.length,sendBefore+1);assert.match(JSON.stringify(modelInputs.at(-1)),/Preciso de uma tela/);
await event({phone:newPhone,messageId:'voice-first',audio:audioPayload});assert.equal(transcriptions,1);assert.equal(outbound.length,sendBefore+1);
transcriptText='iPhone 12';await event({phone:newPhone,messageId:'voice-second',audio:audioPayload});assert.equal(transcriptions,2);assert.equal((await core.one('SELECT status FROM conversations WHERE id=?',voiceChat.id)).status,'human');const cards=await core.all("SELECT card_data FROM messages WHERE conversation_id=? AND role='assistant' AND card_data!=''",voiceChat.id);assert.match(JSON.stringify(cards),/INCELL/);assert.match(JSON.stringify(cards),/OLED/);assert.ok(outbound.length>sendBefore+1);assert.doesNotMatch(JSON.stringify(cards),/\"stock\":/);
sendBefore=outbound.length;await event({phone:newPhone,messageId:'after-handoff',audio:audioPayload});assert.equal(transcriptions,2);assert.equal(outbound.length,sendBefore);const after=await core.one("SELECT * FROM messages WHERE conversation_id=? AND role='user' ORDER BY rowid DESC LIMIT 1",voiceChat.id);assert.equal(parseMedia(after.media_data).state,'ready');assert.equal((await api.POST(req('POST','?action=transcribe&id='+after.id,'no-user'))).status,401);assert.equal((await api.POST(req('POST','?action=transcribe&id='+after.id))).status,200);assert.equal(transcriptions,3);assert.equal(outbound.length,sendBefore);assert.equal((await api.POST(req('POST','?action=transcribe&id='+after.id))).status,200);assert.equal(transcriptions,3);
transcriptFailure=true;await event({phone:'5517999984444',messageId:'bad-audio',audio:audioPayload});const failedChat=await core.one('SELECT * FROM conversations WHERE phone=?','5517999984444');const failedAudio=await core.one("SELECT * FROM messages WHERE conversation_id=? AND role='user'",failedChat.id);assert.equal(failedChat.status,'human');assert.equal(parseMedia(failedAudio.media_data).state,'ready');assert.equal(parseMedia(failedAudio.media_data).transcriptionState,'unavailable');assert.equal(outbound.length,sendBefore);assert.equal(await (await import('../lib/server/ceci-production-health.ts')).productionIncident(),null);
await event({phone:'5517999985555',messageId:'voice-once',audio:{...audioPayload,viewOnce:true}});assert.equal(transcriptions,4);assert.equal(outbound.length,sendBefore);assert.equal(server.providerMediaUrl('https://f004.backblazeb2.com/file/another-bucket/private.ogg'),'');assert.equal(server.providerMediaUrl('https://f004.backblazeb2.com.evil.test/file/temp-file-download/instances/fixture/a.ogg'),'');
transcriptFailure=false;transcriptText='Manda entregar os dois por favor';const modelsBefore=modelInputs.length;await event({phone:'5517999986666',messageId:'ambiguous-voice',audio:audioPayload});const ambiguousChat=await core.one("SELECT * FROM conversations WHERE phone=?",'5517999986666');assert.equal(ambiguousChat.status,'human');assert.equal(outbound.length,sendBefore);assert.equal(modelInputs.length,modelsBefore);assert.equal(parseMedia((await core.one("SELECT media_data FROM messages WHERE conversation_id=? AND role='user'",ambiguousChat.id)).media_data).transcriptionState,'ready');
console.log('PASS voice: actual Ogg fixture from documented Backblaze URL, authenticated player, transcription in same message/context, full catalog handoff, duplicate callback ignored, human ownership/manual transcript, isolated audio failure');

await core.setting('ceci:sessionPolicy',{mode:'daily',updatedAt:Date.now()});
const priorFetch=globalThis.fetch,photoPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZX0AAAAASUVORK5CYII=','base64');
const labeled={kind:'part',items:[{part:'tela',model:'iPhone 12'}]},unclear={kind:'unclear',items:[]};
let visionCalls=0,visionOutput=labeled,visionError=false,supportCalls=0,lastSupportInput,supportOverride;
const supportResponse=(req)=>{
 supportCalls++;lastSupportInput=req;
 const last=req.conversa.at(-1),text=req.conversa.map(x=>x.texto).join(' '),used=req.pergunta_ja_feita;
 if(supportOverride)return supportOverride;
 if(req.foto_precisa_conferencia&&!used)return {next:'ask',reply:'Recebi a imagem. Ela é de qual pedido?'};
 if(req.assunto==='foto'&&req.conversa.at(-1).leitura==='unclear')return {next:'ask',reply:'Recebi a foto. O que você quer que eu confira nela?'};
 if(req.assunto==='foto'&&req.conversa.at(-1).leitura==='unavailable')return {next:'ask',reply:'Não consegui abrir a foto. Pode reenviar ou contar o que você precisa?'};
 if(last.arquivo==='video'&&!used)return {next:'ask',reply:'Recebi o vídeo. O que acontece nele com a peça?'};
 if(req.assunto==='garantia'&&!used)return {next:'ask',reply:'Poxa, me conta o que aconteceu com a peça?'};
 if(req.assunto==='nota'&&!used)return {next:'ask',reply:'Recebi a nota. Você precisa da segunda via ou de alguma correção?'};
 if(/pedido 12345/i.test(text))return {next:'team',reply:'Entendi o que precisa ser conferido no pedido.'};
 return {next:'ask',reply:'Me conta um pouco mais do que você precisa?'};
};
globalThis.fetch=async(input,init={})=>{
 const url=new URL(String(input));
 if(url.href==='https://storage.googleapis.com/fixture/photo.png')return new Response(photoPng,{headers:{'content-type':'image/png'}});
 if(url.hostname==='api.openai.com'&&url.pathname==='/v1/responses'){
  const body=JSON.parse(init.body);
  if(body.text?.format?.name==='ceci_atendimento_geral'){
    assert.match(body.instructions,/não de cotação/);
    const context=JSON.parse(body.input[0].content);
    assert.ok(!JSON.stringify(context).includes('storage.googleapis.com'));
    return Response.json({output_text:JSON.stringify(supportResponse(context))});
  }
  if(body.model==='gpt-5-mini'){
   visionCalls++;assert.equal(body.store,false);assert.equal(body.text.format.type,'json_schema');
   assert.equal(body.input[0].content[0].type,'input_image');
   assert.deepEqual(Buffer.from(body.input[0].content[0].image_url.split(',')[1],'base64'),photoPng);
   assert.doesNotMatch(JSON.stringify(body),/storage.googleapis.com|fixture-client-token|5517999/);
   if(visionError)return Response.json({error:{code:'unsupported_image'}},{status:400});
   return Response.json({output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(visionOutput)}]}]});
  }
 }
 return priorFetch(input,init);
};
const photoPayload={imageUrl:'https://storage.googleapis.com/fixture/photo.png',mimeType:'image/png'};
const photoTurn=(phone,key,extra={})=>event({phone,messageId:key,image:{...photoPayload,...extra}});
const getChat=phone=>core.one('SELECT * FROM conversations WHERE phone=?',phone);
const photoPhone='5517999870001',sentBeforePhoto=outbound.length;
await photoTurn(photoPhone,'photo-label');
assert.equal(visionCalls,1);assert.equal(outbound.length,sentBeforePhoto+1);
assert.match(outbound.at(-1).payload.message,/89,90/);assert.match(outbound.at(-1).payload.message,/129,90/);
assert.doesNotMatch(outbound.at(-1).payload.message,/7 unidades|9 unidades/i);
const photoChat=await getChat(photoPhone);
const photoReceived=await core.one("SELECT * FROM messages WHERE conversation_id=? AND role='user'",photoChat.id);
assert.equal(photoReceived.body,'[Foto]');assert.equal(parseMedia(photoReceived.media_data).state,'ready');
assert.deepEqual(parseMedia(photoReceived.media_data).imageReading,labeled);
assert.equal((await api.GET(req('GET','?id='+photoReceived.id))).status,200);
await photoTurn(photoPhone,'photo-label');assert.equal(visionCalls,1);assert.equal(outbound.length,sentBeforePhoto+1);

const quotedBattery={...catalog[0],id:203,nome:'BATERIA IPHONE 12',valorVenda:55.40};
catalog.push(quotedBattery);
await core.run("INSERT INTO products(id,name,search,category,data,synced) VALUES(203,?,?,'Peças',?,?)",quotedBattery.nome,quotedBattery.nome.toLowerCase(),JSON.stringify(quotedBattery),Date.now());
visionOutput={kind:'part',items:[{part:'bateria',model:'iPhone 12'}]};
await photoTurn(photoPhone,'photo-new-request',{caption:'Quanto custa essa peça?'});
assert.match(outbound.at(-1).payload.message,/55,40/);assert.doesNotMatch(outbound.at(-1).payload.message,/89,90|129,90/);
const blurry='5517999870002';
visionOutput=unclear;await photoTurn(blurry,'photo-blur');assert.match(outbound.at(-1).payload.message,/o que você quer que eu confira nela/i);assert.doesNotMatch(outbound.at(-1).payload.message,/R\$/);assert.equal((await getChat(blurry)).status,'bot');

const partialPhotoPhone='5517999870003';
visionOutput={kind:'part',items:[{part:'tela',model:''}]};await photoTurn(partialPhotoPhone,'photo-no-model');
assert.match(outbound.at(-1).payload.message,/modelo/i);assert.doesNotMatch(outbound.at(-1).payload.message,/R\$/);
const count=visionCalls;await event({phone:partialPhotoPhone,messageId:'photo-confirm-model',text:{message:'iPhone 12'}});
assert.equal(visionCalls,count);assert.match(outbound.at(-1).payload.message,/89,90/);

const paid='5517999870004';visionOutput={kind:'team',items:[]};
await photoTurn(paid,'photo-receipt');assert.match(outbound.at(-1).payload.message,/qual pedido/i);assert.doesNotMatch(outbound.at(-1).payload.message,/pago|confirmado|R\$/i);assert.equal((await getChat(paid)).status,'bot');
await event({phone:paid,messageId:'receipt-order',text:{message:'É do pedido 12345.'}});
assert.equal((await getChat(paid)).status,'human');assert.match(outbound.at(-1).payload.message,/equipe conferir/i);
const whileHuman=visionCalls,afterManual=outbound.length;
await photoTurn(paid,'photo-while-team');assert.equal(visionCalls,whileHuman);assert.equal(outbound.length,afterManual);

visionError=true;
await photoTurn('5517999870005','photo-provider-failure');
assert.match(outbound.at(-1).payload.message,/reenviar/);assert.equal(await (await import('../lib/server/ceci-production-health.ts')).productionIncident(),null);
await photoTurn('5517999870006','caption-even-if-image-unavailable',{caption:'Tela iPhone 12'});
assert.match(outbound.at(-1).payload.message,/89,90/);
const onceBefore=visionCalls;
await photoTurn('5517999870007','photo-once',{viewOnce:true});assert.equal(visionCalls,onceBefore);
const videoPhone='5517999870008';const supportStart=supportCalls;visionError=false;
await event({phone:videoPhone,messageId:'video-nonquote',video:{...payloads[2].video,caption:'A tela que comprei veio com defeito'}});
assert.equal((await getChat(videoPhone)).status,'bot');assert.match(outbound.at(-1).payload.message,/recebi o vídeo/i);
assert.equal(lastSupportInput.conversa.at(-1).leitura,'somente legenda e tipo; conteúdo não verificado');
await event({phone:videoPhone,messageId:'video-nonquote',video:payloads[2].video});
assert.equal(supportCalls,supportStart+1);
visionOutput=labeled;
await photoTurn(videoPhone,'warranty-extra-photo');
assert.equal((await getChat(videoPhone)).status,'bot');assert.doesNotMatch(outbound.at(-1).payload.message,/R\$|89,90|129,90/);
assert.deepEqual(lastSupportInput.conversa.at(-1).indicios,labeled.items);
await event({phone:videoPhone,messageId:'video-followup',text:{message:'A tela fica piscando. É a do pedido 12345.'}});
assert.match(outbound.at(-1).payload.message,/equipe conferir/i);assert.equal((await getChat(videoPhone)).status,'human');
const videoChat=await getChat(videoPhone);
const videoNote=await core.one("SELECT body FROM messages WHERE conversation_id=? AND role='note' AND body LIKE 'Encaminhamento automático:%'",videoChat.id);
assert.match(videoNote.body,/piscando/);assert.match(videoNote.body,/\[Vídeo\]/);

const invoicePhone='5517999870009';
await event({phone:invoicePhone,messageId:'nota-fiscal',document:{...payloads[3].document,fileName:'Nota-fiscal.pdf',caption:'Essa é a nota fiscal'}});
assert.equal((await getChat(invoicePhone)).status,'bot');assert.match(outbound.at(-1).payload.message,/segunda via ou de alguma correção/);
const beforeQuote=supportCalls;
await event({phone:invoicePhone,messageId:'from-invoice-to-quote',text:{message:'Qual o preço da tela iPhone 12?'}});
assert.equal(supportCalls,beforeQuote);assert.match(outbound.at(-1).payload.message,/89,90/);assert.match(outbound.at(-1).payload.message,/129,90/);

const noPromise='5517999870010';
supportOverride={next:'answer',reply:'O pagamento foi confirmado. Seu pedido saiu.'};
await event({phone:noPromise,messageId:'no-payment-proof',text:{message:'Meu Pix caiu?'}});
assert.doesNotMatch(outbound.at(-1).payload.message,/confirmado|saiu/);
supportOverride=undefined;
await event({phone:noPromise,messageId:'wants-human',text:{message:'Quero falar com alguém da equipe.'}});
assert.equal((await getChat(noPromise)).status,'human');
const waits='5517999870011';
supportOverride={next:'team',reply:'Entendi.'};
await event({phone:waits,messageId:'unspecified-video',video:{...payloads[2].video,caption:''}});
assert.equal((await getChat(waits)).status,'bot');assert.match(outbound.at(-1).payload.message,/o que acontece no vídeo/);
await event({phone:waits,messageId:'unspecified-video-answer',text:{message:'Não sei explicar.'}});
assert.equal((await getChat(waits)).status,'human');assert.match(outbound.at(-1).payload.message,/equipe conferir/);
supportOverride=undefined;
console.log('PASS general support: PDF and video clarification before handoff, context copied to internal note, receipt with order reference, unsafe confirmation rejected, and return to exact quote without support interception.');
console.log('PASS vision: image bytes remain private; visual label -> exact live catalog prices; unreadable and partial photos ask only for missing info; receipts and claimed chats stay with the team; vision outage and view-once isolated.');
// Real receipt callback shares the exact original attachment with the central.
const receiptPhone='5517999888345',nativeReceipt={phone:receiptPhone,messageId:'mp-receipt-1000123',fromMe:true,fromApi:true,document:{...payloads[3].document,fileName:'compra1000123.pdf',caption:'Obrigado pela preferência, segue em anexo seu recibo.'}};
const countBeforeReceipts=outbound.length;
await event(nativeReceipt);
const receiptChat=await getChat(receiptPhone);
const receiptMessage=await core.one("SELECT * FROM messages WHERE conversation_id=? AND role='agent'",receiptChat.id);
assert.equal(receiptMessage.author_name,'Recibo de venda');assert.equal(parseMedia(receiptMessage.media_data).saleReceiptId,1000123);
assert.equal((await api.GET(req('GET','?id='+receiptMessage.id))).status,200);
await event(nativeReceipt);await event({...nativeReceipt,messageId:'another-callback-for-the-same-sale'});
assert.equal((await core.one('SELECT COUNT(*) AS n FROM messages WHERE conversation_id=?',receiptChat.id)).n,1);
assert.equal(outbound.length,countBeforeReceipts,'the native PDF already went to the customer');
console.log('PASS MercadoPhone native receipt is archived once, including fromApi echo, without starting Ceci or sending twice.');
sql.close();
