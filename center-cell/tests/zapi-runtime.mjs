/** Real routes/engine, isolated D1, and fixture-only provider HTTP. */
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {fileURLToPath} from 'node:url';
registerHooks({resolve(s,c,next){
 if(s==='next/headers')return {url:'data:text/javascript,export const headers=async()=>new Headers()',shortCircuit:true};
 if(s==='cloudflare:workers')return {url:'data:text/javascript,export const env=globalThis.__zapiFixture;export const waitUntil=p=>globalThis.__zapiTasks.push(p)',shortCircuit:true};
 if(s.startsWith('.')&&c.parentURL?.startsWith('file:')){const u=new URL(s,c.parentURL);if(!/\.[a-z]+$/i.test(u.pathname)&&existsSync(fileURLToPath(u)+'.ts'))return next(u.href+'.ts',c);}return next(s,c);
}});
const sql=new DatabaseSync(':memory:');for(const f of readdirSync(new URL('../drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new URL('../drizzle/'+f,import.meta.url),'utf8'));
class Statement{constructor(q,args=[]){this.q=q;this.args=args;}bind(...args){return new Statement(this.q,args);}async all(){return {results:sql.prepare(this.q).all(...this.args)}}async first(){return sql.prepare(this.q).get(...this.args)||null}async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.args).changes)}}}}
const DB={prepare:q=>new Statement(q),batch:async ss=>{sql.exec('BEGIN');try{const out=[];for(const s of ss)out.push(await s.run());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const instance='AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',phone='5517999990000';
globalThis.__zapiTasks=[];globalThis.__zapiFixture={DB,ZAPI_INSTANCE_ID:instance,ZAPI_INSTANCE_TOKEN:'fixture-instance-token',ZAPI_CLIENT_TOKEN:'fixture-client-token',ZAPI_WEBHOOK_SECRET:'fixture-callback-secret',ZAPI_WEBHOOK_URL:'https://fixture.test/api/z-api/events',OPENAI_API_KEY:'fixture-ai-key',MERCADOPHONE_API_KEY:'fixture-erp-key'};
const core=await import('../lib/server/core.ts'),zapi=await import('../lib/server/zapi.ts'),hooks=process.env.ZAPI_EVENTS_COMPILED==='1'?await import(new URL('../dist/server/_next/static/'+readdirSync(new URL('../dist/server/_next/static/',import.meta.url)).find(name=>name.endsWith('.js')&&readFileSync(new URL('../dist/server/_next/static/'+name,import.meta.url),'utf8').includes('zapi_webhook_processing_failed')),import.meta.url)):await import('../app/api/z-api/events/route.ts'),pair=process.env.ZAPI_PAIR_COMPILED==='1'?await import(new URL('../dist/server/_next/static/'+readdirSync(new URL('../dist/server/_next/static/',import.meta.url)).find(name=>name.endsWith('.js')&&readFileSync(new URL('../dist/server/_next/static/'+name,import.meta.url),'utf8').includes('QR Code pronto. O recebimento está sendo preparado em segundo plano.')),import.meta.url)):await import('../app/api/whatsapp-web/route.ts'),auth=await import('../lib/server/app-auth.ts');
let connected=false,calls=[],sends=[],modelCalls=0,modelInputs=[],statusOverride=null,statusHttp=200,qrFailure=false,webhookFailure=false,webhookGate=null,chatRows=[],modelFailure=false,chatFailure=false,erpCalls=0,modelHook=null;
const destinations=new Map([['received-delivery','https://old.test/wrong-receiver']]);
globalThis.fetch=async(input,init={})=>{
 const u=new URL(String(input));
 if(u.hostname==='platform.mercadophone.tech'){erpCalls++;if(u.pathname.endsWith('/stores'))return Response.json({stores:[{system_unit_id:4046,name:'Fixture'}]});if(u.pathname.endsWith('/customers'))return Response.json({items:[],total:0,page:1,limit:20});}
 if(u.hostname==='api.z-api.io'){
  assert.equal(init.headers['Client-Token'],'fixture-client-token');assert.equal(init.redirect,'manual');
  assert.ok(u.pathname.startsWith('/instances/'+instance+'/token/fixture-instance-token/'));
  const path=u.pathname.split('/token/fixture-instance-token')[1];calls.push({path,method:init.method});
  if(path.startsWith('/update-webhook-')){if(webhookGate)await webhookGate;assert.equal(init.method,'PUT');const value=new URL(JSON.parse(init.body).value);assert.equal(value.origin,'https://fixture.test');assert.equal(value.pathname,'/api/z-api/events');assert.equal(value.searchParams.get('key'),globalThis.__zapiFixture.ZAPI_WEBHOOK_SECRET);if(webhookFailure)return Response.json({});destinations.set(path.slice('/update-webhook-'.length),value.href);return Response.json({value:true});}
  if(path==='/update-notify-sent-by-me'){assert.deepEqual(JSON.parse(init.body),{notifySentByMe:true});return Response.json({value:true});}
  if(path==='/chats'){if(chatFailure)return Response.json({error:'fixture unavailable'},{status:503});const page=Number(u.searchParams.get('page')),size=Number(u.searchParams.get('pageSize'));return Response.json(chatRows.slice((page-1)*size,page*size));}
  if(path==='/status')return Response.json(statusOverride||{connected,error:connected?'You are already connected.':'You are not connected.',smartphoneConnected:connected},{status:statusHttp});
  if(path==='/qr-code/image')return Response.json(qrFailure?{error:'You are not connected.'}:{value:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB'});
  if(path==='/disconnect'){connected=false;return Response.json({value:true});}
  if(path==='/profile-picture')return Response.json([{link:'https://pps.whatsapp.net/fixture.jpg'}]);
  if(path==='/send-text'){sends.push(JSON.parse(init.body));return Response.json({messageId:'fixture-out-'+sends.length});}
 }
 if(u.hostname==='api.openai.com'){
  modelCalls++;const payload=JSON.parse(init.body);modelInputs.push(payload);if(modelHook){const hook=modelHook;modelHook=null;await hook();}assert.equal(payload.model,'gpt-5.6-terra');
  if(modelFailure)return Response.json({error:{code:'credit_balance_exhausted',type:'insufficient_quota'}},{status:429});
  if(!payload.tools)return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'OK'}]}]});
  return Response.json({output:[{type:'function_call',name:'responder_cliente',call_id:crypto.randomUUID(),arguments:JSON.stringify({texto:'Oi! Qual peça você precisa e para qual modelo?',proximoPasso:'',contexto:{fatos:[],pendencia:'Peça e modelo',proximaAcao:'Consultar catálogo'}})}],usage:{input_tokens:100,output_tokens:30}});
 }
 throw new Error('Fixture blocked network escape: '+u.hostname);
};
await core.setting('config',{...core.defaults,whatsappMode:'web',enabled:false,sharedInbox:true,flowMode:'catalog_handoff'});await core.setting('ceci:manualPause',true);
await core.run("INSERT INTO products(id,name,search,category,data,synced) VALUES(1,'TELA FIXTURE','tela fixture','Peças','{}',?)",Date.now());
await core.run('DELETE FROM app_sessions');await core.run('DELETE FROM app_users');
await core.run("INSERT INTO app_users(id,role,username,email,display_name,password_hash,salt,created,updated,must_change_password) VALUES('fixture-owner','admin','fixture','fixture@example.test','Fixture','unused','unused',?,?,0)",Date.now(),Date.now());
const token=await auth.createSession('fixture-owner');
// Resolve the actual cookie constant without reimplementing auth.
const cookieName=readFileSync(new URL('../lib/server/app-auth.ts',import.meta.url),'utf8').match(/const COOKIE\s*=\s*['"]([^'"]+)/)[1];
const adminHeaders={cookie:cookieName+'='+token,'Content-Type':'application/json',origin:'https://fixture.test'};
assert.equal((await pair.GET(new Request('https://fixture.test/api/whatsapp-web',{headers:{cookie:''}}))).status,403);
assert.equal((await pair.POST(new Request('https://fixture.test/api/whatsapp-web',{method:'POST',headers:{...adminHeaders,origin:'https://evil.test'},body:'{"action":"connect"}'}))).status,403);
delete globalThis.__zapiFixture.ZAPI_CLIENT_TOKEN;const pending=await pair.GET(new Request('https://fixture.test/api/whatsapp-web',{headers:adminHeaders}));assert.equal((await pending.json()).state,'unconfigured');assert.equal(calls.length,0);globalThis.__zapiFixture.ZAPI_CLIENT_TOKEN='fixture-client-token';
await core.setting('check:whatsappWeb',{connected:true,at:Date.now()});assert.equal(await zapi.connection(),null,'old provider cannot validate new connection');
const qr=await zapi.connect();assert.equal(qr.state,'qr');assert.ok(qr.expiresAt>Date.now()+19000);assert.equal(calls.filter(c=>c.path.startsWith('/update-webhook-')).length,5);assert.equal(await zapi.webhookConfigured(),true);
assert.equal((await core.config()).enabled,false,'a QR alone is not a confirmed connection');assert.equal(await core.getSetting('ceci:manualPause'),true);
assert.equal(destinations.get('received-delivery'),destinations.get('received'),'priority callback must not keep routing to the old receiver');
assert.equal(zapi.qrView({challenge:'fixture'}).state,'challenge');assert.throws(()=>zapi.qrView({value:'https://evil.test/qr.png'}),/QR Code válido/);
connected=true;const before=calls.filter(c=>c.path==='/qr-code/image').length;assert.equal((await zapi.connect()).state,'connected');assert.equal(calls.filter(c=>c.path==='/qr-code/image').length,before,'connected number must not regenerate QR');
assert.equal((await core.config()).enabled,true,'confirmed QR connection activates Ceci without historical internal/receiver checks');assert.equal(await core.getSetting('ceci:manualPause'),false);assert.equal(await zapi.received(),null);assert.equal(modelCalls,0,'connection must not spend tokens or send unsolicited greetings');
const active=await (await pair.GET(new Request('https://fixture.test/api/whatsapp-web',{headers:adminHeaders}))).json();assert.equal(active.ceci.active,true);
await core.setting('ceci:manualPause',true);await zapi.status();assert.equal(await core.getSetting('ceci:manualPause'),true,'status polling preserves a later manual pause');
await core.setting('config',{...await core.config(),enabled:false});await core.setting('zapi:webhooks',{ok:true,fingerprint:'old-four-callback-policy'});await core.setting('zapi:startOnConnect',null);
await hooks.POST(new Request('https://fixture.test/api/z-api/events?key=fixture-callback-secret',{method:'POST',body:JSON.stringify({type:'ConnectedCallback',instanceId:instance,connected:true})}));
assert.equal(await zapi.webhookConfigured(),true,'already paired sessions repair outdated callbacks');assert.equal((await core.config()).enabled,true);assert.equal(await core.getSetting('ceci:manualPause'),false,'existing connection adopts the requested auto startup once');
webhookFailure=true;await assert.rejects(zapi.setup(true),/não confirmou o recebimento/);assert.equal(await zapi.webhookConfigured(),false,'failed repair cannot retain a configured badge');webhookFailure=false;await zapi.setup(true);
await core.setting('config',{...await core.config(),enabled:false});delete globalThis.__zapiFixture.OPENAI_API_KEY;await zapi.status();assert.equal((await core.config()).enabled,false,'missing real AI credentials block startup');globalThis.__zapiFixture.OPENAI_API_KEY='fixture-ai-key';await zapi.status();assert.equal((await core.config()).enabled,true,'configured prerequisites resume without retesting');
globalThis.__zapiFixture.ZAPI_WEBHOOK_SECRET='rotated-callback-secret';assert.equal(await zapi.webhookConfigured(),false,'callback-secret rotation invalidates stored setup');await zapi.setup();globalThis.__zapiFixture.ZAPI_WEBHOOK_SECRET='fixture-callback-secret';await zapi.setup();
console.log('PASS QR startup: saved pause recovered once, no circular first-message/internal-test gate, current callback policy repairs paired sessions, both priority destinations set, explicit later pause preserved and no token spend');
// Z-API documents `error` as an informational field in successful status responses.
for(const error of ['You are not connected','You need to restore the session.']){
 connected=false;statusOverride={connected:false,error,smartphoneConnected:false};await core.setting('check:whatsappWeb',null);
 const get=await pair.GET(new Request('https://fixture.test/api/whatsapp-web',{headers:adminHeaders}));assert.equal(get.status,200);const body=await get.json();assert.equal(body.state,'offline');assert.equal(body.error,undefined);
 const response=await pair.POST(new Request('https://fixture.test/api/whatsapp-web',{method:'POST',headers:adminHeaders,body:'{"action":"connect"}'}));assert.equal(response.status,200);const pairing=await response.json();assert.equal(pairing.state,'qr');assert.match(pairing.qr,/^data:image\/png;base64,/);assert.ok(pairing.expiresAt>Date.now()+19000);
}
for(const invalid of [{error:'Invalid Client-Token'},{connected:false,error:'Invalid instance token'},{connected:'false',error:'You are not connected.'}]){statusOverride=invalid;await assert.rejects(zapi.connect(),/Z-API/);}
statusOverride={connected:false,error:'You are not connected.'};statusHttp=401;await assert.rejects(zapi.connect(),/credenciais/);statusHttp=200;
qrFailure=true;await assert.rejects(zapi.connect(),/não confirmou a operação/);qrFailure=false;statusOverride=null;connected=true;
console.log('PASS reported QR regression: documented informational status is accepted, HTTP status/QR routes work, real token failures and malformed states remain blocked');
assert.equal(await zapi.avatar(phone),'https://pps.whatsapp.net/fixture.jpg');
console.log('PASS pairing: auth, CSRF, required Client-Token, five authenticated webhooks, real QR lifecycle, challenge, connected shortcut and profile picture');
connected=false;await core.setting('zapi:webhooks',null);await core.setting('check:whatsappWeb',null);let releaseHooks;webhookGate=new Promise(resolve=>releaseHooks=resolve);
let deadline;const request=pair.POST(new Request('https://fixture.test/api/whatsapp-web',{method:'POST',headers:adminHeaders,body:'{"action":"connect"}'}));
const immediate=await Promise.race([request,new Promise((_,reject)=>deadline=setTimeout(()=>reject(new Error('QR was blocked by callback setup')),300))]);clearTimeout(deadline);const immediateQR=await immediate.json();assert.equal(immediate.status,200);assert.equal(immediateQR.state,'qr');assert.ok(immediateQR.qr);assert.ok(immediateQR.expiresInMs>0&&immediateQR.expiresInMs<=20000);assert.match(immediateQR.warning,/segundo plano/);assert.equal(await zapi.webhookConfigured(),false);releaseHooks();webhookGate=null;await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal(await zapi.webhookConfigured(),true);connected=true;await zapi.status();
console.log('PASS reported pairing regression: QR response is returned while webhook preparation is still pending, then background setup completes; relative validity is delivered to the client');
// Reported production screenshot: all connections present, already-connected
// session carrying an old manual pause from a previous release. No new QR.
const manageAuto=process.env.ZAPI_MANAGE_COMPILED==='1'?await import(new URL('../dist/server/_next/static/'+readdirSync(new URL('../dist/server/_next/static/',import.meta.url)).find(name=>name.endsWith('.js')&&readFileSync(new URL('../dist/server/_next/static/'+name,import.meta.url),'utf8').includes('Não foi possível carregar os dados. Tente novamente.')),import.meta.url)):await import('../app/api/manage/route.ts');const beforeRepairCalls=modelCalls,beforeRepairSends=sends.length;
const autoDashboard=()=>manageAuto.GET(new Request('https://fixture.test/api/manage',{headers:adminHeaders}));
await core.run('DELETE FROM settings WHERE key=?','ceci:activationPolicy');await core.setting('ceci:manualPause',true);await core.setting('config',{...await core.config(),enabled:false});await core.setting('zapi:startOnConnect',{instanceId:instance,pending:false});
let dashboard=await autoDashboard();assert.equal(dashboard.status,200);let repaired=await dashboard.json();assert.equal(repaired.config.enabled,true);assert.equal(repaired.ceciPaused,false);assert.equal(repaired.activation.automation.ready,true);assert.ok(await core.getSetting('ceci:activationPolicy'));assert.equal(modelCalls,beforeRepairCalls);assert.equal(sends.length,beforeRepairSends);
// An explicit pause saved after the repair is different from obsolete state.
const cfgPost=async(config,automationIntent)=>manageAuto.POST(new Request('https://fixture.test/api/manage',{method:'POST',headers:adminHeaders,body:JSON.stringify({action:'config',config,automationIntent})}));
let pause=await cfgPost({...await core.config(),enabled:false},true);assert.equal(pause.status,200,await pause.text());dashboard=await autoDashboard();repaired=await dashboard.json();assert.equal(repaired.config.enabled,false);assert.equal(repaired.ceciPaused,true);assert.equal(sends.length,beforeRepairSends);
// Save an unrelated setting with a stale enabled flag, then reconnect.
await cfgPost({...await core.config(),enabled:true,hours:'Fixture horário'},false);assert.equal((await core.config()).enabled,false);assert.equal(await core.getSetting('ceci:manualPause'),true);
await hooks.POST(new Request('https://fixture.test/api/z-api/events?key=fixture-callback-secret',{method:'POST',body:JSON.stringify({type:'DisconnectedCallback',instanceId:instance,disconnected:true})}));await hooks.POST(new Request('https://fixture.test/api/z-api/events?key=fixture-callback-secret',{method:'POST',body:JSON.stringify({type:'ConnectedCallback',instanceId:instance,connected:true})}));assert.equal(await core.getSetting('ceci:manualPause'),false);assert.equal((await core.config()).enabled,true);assert.equal(sends.length,beforeRepairSends);
// A stale disabled value in a settings editor must not disable live production.
await cfgPost({...await core.config(),enabled:false,hours:'Fixture horário atualizado'},false);assert.equal((await core.config()).enabled,true);assert.equal(await core.getSetting('ceci:manualPause'),false);
// First inbound is also a recovery path when no dashboard is open. Known
// account failures do not allow the migration to activate or send anything.
const {activateCeciForInbound}=await import('../lib/server/ceci-inbound.ts');await core.run('DELETE FROM settings WHERE key=?','ceci:activationPolicy');await core.setting('ceci:manualPause',true);await core.setting('config',{...await core.config(),enabled:false});await core.setting('ceci:productionIncident',{active:true,reason:'CECI_MODEL_CREDITS',at:Date.now()});assert.equal(await activateCeciForInbound(await core.config()),false);assert.equal(await core.getSetting('ceci:manualPause'),true);assert.equal(await core.getSetting('ceci:activationPolicy'),null);await core.setting('ceci:productionIncident',{active:false,at:Date.now()});
assert.equal(await activateCeciForInbound(await core.config()),true);assert.equal(await core.getSetting('ceci:manualPause'),false);assert.equal(sends.length,beforeRepairSends);assert.equal(modelCalls,beforeRepairCalls);
console.log('PASS screenshot regression: existing connected session adopts automatic production activation through dashboard/inbound, current explicit pause and credit circuit honored, unrelated stale edits cannot pause, reconnect starts without replay');


const received=(extra={})=>({type:'ReceivedCallback',instanceId:instance,messageId:crypto.randomUUID(),phone,fromMe:false,fromApi:false,isGroup:false,momment:Date.now(),senderName:'Cliente fixture',text:{message:'Oi'},senderPhoto:'https://pps.whatsapp.net/fixture.jpg',...extra});
const event=(p,key='fixture-callback-secret')=>hooks.POST(new Request('https://fixture.test/api/z-api/events?key='+key,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)}));
assert.equal((await event(received(),'wrong')).status,403);assert.equal((await event(received({instanceId:'wrong'}))).status,403);
for(const field of ['fromApi','isGroup','isNewsletter','isEdit','waitingMessage','isStatusReply','broadcast'])assert.equal((await event(received({[field]:true}))).status,200);
assert.equal((await core.one('SELECT COUNT(*) AS n FROM messages')).n,0);
const beforeGreetingE=erpCalls;const first=received();assert.equal((await event(first)).status,200);await Promise.all(globalThis.__zapiTasks.splice(0));
assert.equal(sends.length,1);assert.equal(sends[0].phone,phone);assert.match(sends[0].message,/Qual peça/);assert.equal(modelCalls,1);assert.equal(erpCalls,beforeGreetingE,'Greeting must not wait for ERP');assert.ok(modelInputs.at(-1).tools.every(t=>['responder_cliente','encaminhar_humano'].includes(t.name)));assert.match(modelInputs.at(-1).instructions,/cadastro será consultado/);assert.ok((await core.getSetting('check:ceciReply')).durationMs>=0);
const c=await core.one("SELECT * FROM conversations WHERE phone=? AND channel='whatsapp_web'",phone);assert.ok(c);assert.equal((await core.getSetting('chatAvatar:'+c.id)).url,'https://pps.whatsapp.net/fixture.jpg');
assert.equal((await event(first)).status,200);await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal(sends.length,1,'retried inbound must not send a second answer');assert.equal((await core.one("SELECT COUNT(*) AS n FROM messages WHERE role='user'")).n,1);
const held='zapi:inbound:'+instance+':'+phone;await core.setting(held,{token:'other',expires:Date.now()+30000});const delayed=received();assert.equal((await event(delayed)).status,503);await core.run('DELETE FROM settings WHERE key=?',held);assert.equal((await event(delayed)).status,200);await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal((await core.one('SELECT COUNT(*) AS n FROM conversations WHERE phone=?',phone)).n,1);
await core.run("UPDATE conversations SET status='human',assigned='fixture-owner' WHERE id=?",c.id);const sentBefore=sends.length;assert.equal((await event(received())).status,200);assert.equal(globalThis.__zapiTasks.length,0);assert.equal(sends.length,sentBefore);
await core.setting('ceci:manualPause',true);assert.equal((await event(received({phone:'5517999990001'}))).status,200);assert.equal((await core.one('SELECT status FROM conversations WHERE phone=?','5517999990001')).status,'human');assert.equal(globalThis.__zapiTasks.length,0);
await core.setting('ceci:manualPause',false);assert.equal((await event(received({phone:'5517999990002',text:undefined,image:{imageUrl:'https://fixture.test/image'}}))).status,200);assert.equal((await core.one('SELECT status FROM conversations WHERE phone=?','5517999990002')).status,'human');
assert.equal((await event(received({phone:'5517999990001'}))).status,200);await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal((await core.one('SELECT status FROM conversations WHERE phone=?','5517999990001')).status,'bot','untouched conversation created during a pause recovers on new text');
console.log('PASS inbound: authenticated instance, echo/group/edit filtering, inbound → Ceci → Z-API response, duplicate retry, phone lease, human ownership, explicit pause and media fallback');
const manage=await import('../app/api/manage/route.ts'),humanBefore=sends.length;
assert.equal((await manage.POST(new Request('https://fixture.test/api/manage',{method:'POST',headers:adminHeaders,body:JSON.stringify({action:'claimConversation',id:c.id})}))).status,200);
const humanResponse=await manage.POST(new Request('https://fixture.test/api/manage',{method:'POST',headers:adminHeaders,body:JSON.stringify({action:'message',id:c.id,role:'agent',body:'Vou concluir a compra com você.'})}));
assert.equal(humanResponse.status,200,await humanResponse.text());assert.equal(sends.length,humanBefore+1);assert.equal(sends.at(-1).message,'Vou concluir a compra com você.');
console.log('PASS actual operator route: authenticated shared-inbox response goes through Z-API after human assignment');
// Reported screenshot: a number with an old human reply must not remain owned forever.
async function previousSession(suffix,status,old=true,recentClaim=false){
 const id=crypto.randomUUID(),number='551799998'+suffix,at=old?Date.now()-25*60*60*1000:Date.now();
 await core.run("INSERT INTO conversations(id,name,phone,channel,profile,status,assigned,assigned_user_id,claimed_at,updated,last_inbound) VALUES(?,'Cliente antigo',?,'whatsapp_web','lojista',?,'Fixture','fixture-owner',?,?,?)",id,number,status,recentClaim?Date.now():at,at,at);
 const a=await core.addMessage(id,'user','OLD_SESSION_REQUEST'),b=await core.addMessage(id,'agent','OLD_SESSION_ANSWER');await core.run('UPDATE messages SET created=? WHERE id IN (?,?)',at,a,b);
 await core.setting('ceci:memory:'+id,{version:1,cart:[{productId:999,quantity:8}],facts:[],products:[],lastOptions:[999],currentQuoteId:'old-quote',introduced:true,updatedAt:at});
 return {id,number};
}
for(const [suffix,status] of [['0001','human'],['0002','closed']]){
 const previous=await previousSession(suffix,status),before=sends.length;
 await event(received({phone:previous.number,text:{message:'Oi, preciso fazer uma nova cotação'}}));await Promise.all(globalThis.__zapiTasks.splice(0));
 assert.equal(sends.length,before+1);const row=await core.one('SELECT * FROM conversations WHERE id=?',previous.id);assert.equal(row.status,'bot');assert.equal(row.assigned_user_id,'');assert.equal(row.claimed_at,0);assert.equal((await core.getSetting('ceci:memory:'+previous.id)).currentQuoteId,'');assert.doesNotMatch(JSON.stringify(modelInputs.at(-1)),/OLD_SESSION|old-quote/);assert.ok(await core.getSetting('ceci:session:'+previous.id));
}
for(const recentClaim of [false,true]){const active=await previousSession(recentClaim?'0003':'0004','human',recentClaim,recentClaim),before=sends.length;await event(received({phone:active.number}));assert.equal(globalThis.__zapiTasks.length,0);assert.equal(sends.length,before);assert.equal((await core.one('SELECT status FROM conversations WHERE id=?',active.id)).status,'human');}
const returned=await previousSession('0005','human',false),beforeReturn=sends.length;await event(received({phone:returned.number,text:{message:'Oi Fred'}}));assert.equal(globalThis.__zapiTasks.length,0);
const handback=()=>manage.POST(new Request('https://fixture.test/api/manage',{method:'POST',headers:adminHeaders,body:JSON.stringify({action:'conversation',id:returned.id,status:'bot',profile:'lojista',notes:''})}));
assert.equal((await handback()).status,200);await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal(sends.length,beforeReturn+1,'returning to Ceci must process the already received pending text immediately');assert.equal((await core.one('SELECT claimed_at FROM conversations WHERE id=?',returned.id)).claimed_at,0);
assert.equal((await handback()).status,200);await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal(sends.length,beforeReturn+1,'repeating handback must not send a second reply');
await core.setting('ceci:manualPause',true);assert.equal((await handback()).status,409);await core.setting('ceci:manualPause',false);
console.log('PASS reported old-number regression: closed and 24h-idle sessions restart on inbound, stale owner/cart/history cleared, current human sessions and recent claims preserved, explicit handback answers pending text once and surfaces global pause');
await core.setting('ceci:manualPause',true);
const privateLid='999999999999999@lid',sharedLid='888888888888888@lid';
assert.equal((await event(received({phone:privateLid,chatLid:privateLid}))).status,200);assert.ok(await core.one('SELECT id FROM conversations WHERE phone=?','lid:999999999999999'));
assert.equal((await event(received({phone:'5517999990003',chatLid:sharedLid}))).status,200);assert.equal((await event(received({phone:sharedLid,chatLid:sharedLid}))).status,200);assert.equal((await core.one('SELECT COUNT(*) AS n FROM conversations WHERE phone=?','5517999990003')).n,1);
const lidSent=await zapi.send('lid:999999999999999','Resposta ao contato privado.');assert.ok(lidSent);assert.equal(sends.at(-1).phone,privateLid);
console.log('PASS contact privacy: private LID is supported and observed number/LID association preserves the existing conversation');
const outId=await core.addMessage(c.id,'agent','Confirmado.','accepted');await zapi.receipt('early','READ');await zapi.linkMessage('early',outId);assert.equal((await core.one('SELECT status FROM messages WHERE id=?',outId)).status,'read');await zapi.receipt('early','SENT');assert.equal((await core.one('SELECT status FROM messages WHERE id=?',outId)).status,'read');
const nextId=await core.addMessage(c.id,'agent','Enviado.','accepted');await zapi.linkMessage('later',nextId);
for(const status of ['SENT','RECEIVED','READ_BY_ME'])await event({type:'MessageStatusCallback',instanceId:instance,ids:['later'],status,phone});assert.equal((await core.one('SELECT status FROM messages WHERE id=?',nextId)).status,'delivered');await event({type:'MessageStatusCallback',instanceId:instance,ids:['later'],status:'READ',phone});assert.equal((await core.one('SELECT status FROM messages WHERE id=?',nextId)).status,'read');
// Real incident: connect to a number with an active store inbox, then receive
// a wave of historical, human-owned, and genuinely new messages.
const inlet=await import('../lib/server/zapi-inbox.ts'),health=await import('../lib/server/ceci-production-health.ts');
const protectedPhone='5517988880001',freshPhone='5517988880002',oldPhone='5517988880003',manualPhone='5517988880004',ambiguousPhone='5517988880005';
await event({type:'DisconnectedCallback',instanceId:instance,disconnected:true});connected=true;
chatRows=Array.from({length:100},(_,i)=>({phone:'5517888'+String(i).padStart(6,'0'),lastMessageTime:String(Math.floor((Date.now()-60000)/1000)),isGroup:false}));chatRows.push({phone:protectedPhone,lastMessageTime:String(Math.floor((Date.now()-10000)/1000)),unread:'0'});
await core.setting('ceci:manualPause',false);chatFailure=true;await event({type:'ConnectedCallback',instanceId:instance});await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal((await inlet.inboxBoundary(instance)).ready,false);assert.equal((await core.config()).enabled,true);assert.equal((await core.getSetting('check:ceciActivation')).active,true);assert.equal((await core.getSetting('zapi:inboxScan')).code,'CHAT_HTTP_503');let countBefore=sends.length,modelBefore=modelCalls;
await event(received({phone:oldPhone,momment:Date.now()-600000,text:{message:'Por favor'}}));await event(received({phone:ambiguousPhone,text:{message:'Belezaaa'}}));await event(received({phone:manualPhone,fromMe:true,fromApi:false,text:{message:'FRAN: Já separei as peças.'}}));await event(received({phone:manualPhone,text:{message:'Oi'}}));await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal(sends.length,countBefore);assert.equal(modelCalls,modelBefore);
const freshEvent=received({phone:freshPhone});await event(freshEvent);await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal(sends.length,countBefore+1);assert.equal(modelCalls,modelBefore+1);assert.equal((await inlet.inboxBoundary(instance)).ready,false);await event(freshEvent);await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal(sends.length,countBefore+1);
// A live continuation of a known bot conversation works while scan is down.
await event(received({phone:freshPhone,text:{message:'iPhone 12'}}));await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal(sends.length,countBefore+2);countBefore=sends.length;modelBefore=modelCalls;
// An already connected account with the v101 startup failure recovers without a new QR or replay.
const stuck=await inlet.inboxBoundary(instance);await core.setting('zapi:inboxBoundary',{instance,epoch:stuck.epoch,page:1,ready:false});await core.setting('zapi:startupError',{message:'legacy startup pending',at:Date.now()});await core.setting('config',{...await core.config(),enabled:false});const {reconcileConnectedCeci}=await import('../lib/server/ceci-activation.ts');await reconcileConnectedCeci();assert.equal((await core.config()).enabled,true);assert.equal(await core.getSetting('zapi:startupError'),null);assert.equal((await inlet.inboxBoundary(instance)).epoch,stuck.epoch);assert.equal(sends.length,countBefore);assert.equal(modelCalls,modelBefore);
// A first message admitted while history is incomplete must not be sent if a
// previous human owner is discovered before publication.
const racePhone='5517988880012';modelHook=async()=>inlet.protectObservedHumanContact(instance,[racePhone],Date.now()-60000);await event(received({phone:racePhone}));await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal(sends.length,countBefore);assert.equal(modelCalls,modelBefore+1);assert.equal((await core.one('SELECT status FROM conversations WHERE phone=?',racePhone)).status,'human');modelBefore=modelCalls;
// Reconciliation imports history in bounded pages, retaining the original cutover.
const originalEpoch=(await inlet.inboxBoundary(instance)).epoch;chatFailure=false;await core.setting('zapi:inboxScan',{...await core.getSetting('zapi:inboxScan'),nextAt:0});await zapi.status();assert.equal((await inlet.inboxBoundary(instance)).ready,false);await zapi.status();assert.equal((await inlet.inboxBoundary(instance)).ready,true);assert.equal((await inlet.inboxBoundary(instance)).epoch,originalEpoch);assert.ok(calls.filter(c=>c.path==='/chats').length>=5);
await event(received({phone:protectedPhone,text:{message:'Oi'}}));assert.equal(globalThis.__zapiTasks.length,0);assert.equal(sends.length,countBefore);assert.equal(modelCalls,modelBefore);
for(const number of [protectedPhone,oldPhone,manualPhone,ambiguousPhone])assert.equal((await core.one('SELECT status FROM conversations WHERE phone=?',number)).status,'human');
assert.equal((await core.one("SELECT COUNT(*) AS n FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.phone=? AND m.role='agent'",manualPhone)).n,1);
const freshC=await core.one('SELECT * FROM conversations WHERE phone=?',freshPhone);await event(received({phone:freshPhone,fromMe:true,fromApi:true,text:{message:'Echo'}}));assert.equal((await core.one('SELECT status FROM conversations WHERE id=?',freshC.id)).status,'bot');
console.log('PASS production onboarding: history failure independent from activation, new live messages and bot continuations answered exactly once, stale and ambiguous messages stay human, external human ownership preserved, bounded history recovery without resetting cutover');
// Explicit deletion must reset the protection of that contact and its observed LID,
// without responding to a replay of the deleted event or disturbing other customers.
const deletedChat=await core.one('SELECT * FROM conversations WHERE phone=?',protectedPhone),deleteLid='777777777777777@lid';
const oldEvent=received({phone:protectedPhone,chatLid:deleteLid,momment:Date.now()-10,text:{message:'Oi'}});await event(oldEvent);const oldCount=sends.length;
assert.equal((await manage.POST(new Request('https://fixture.test/api/manage',{method:'POST',headers:adminHeaders,body:JSON.stringify({action:'deleteConversation',id:deletedChat.id})}))).status,200);
assert.equal(await core.one('SELECT id FROM conversations WHERE id=?',deletedChat.id),null);await event(oldEvent);assert.equal(await core.one('SELECT id FROM conversations WHERE phone=?',protectedPhone),null);assert.equal(sends.length,oldCount);
const newEvent=received({phone:deleteLid,chatLid:deleteLid,text:{message:'Oi'}});await event(newEvent);await Promise.all(globalThis.__zapiTasks.splice(0));const newChat=await core.one('SELECT * FROM conversations WHERE phone=?',protectedPhone);assert.ok(newChat&&newChat.id!==deletedChat.id);assert.equal(newChat.status,'bot');assert.equal(sends.length,oldCount+1);await event(newEvent);await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal(sends.length,oldCount+1);
// Reconnect turns automation on without a new manual click; repeated connected
// status checks do not override a later deliberate pause. No old chats replay.
await core.setting('ceci:manualPause',true);await core.setting('config',{...await core.config(),enabled:false});const beforeReconnect=sends.length;
const pausedPhone='5517988880010';await event(received({phone:pausedPhone}));const pausedChat=await core.one('SELECT * FROM conversations WHERE phone=?',pausedPhone);assert.equal(pausedChat.status,'human');
assert.match((await core.one("SELECT body FROM messages WHERE conversation_id=? AND role='note'",pausedChat.id)).body,/pausada/);
await event({type:'DisconnectedCallback',instanceId:instance,disconnected:true});chatRows=[{phone:pausedPhone,lastMessageTime:String(Math.floor(Number(pausedChat.last_inbound)/1000))}];await event({type:'ConnectedCallback',instanceId:instance,connected:true});await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal(await core.getSetting('ceci:manualPause'),false);assert.equal((await core.config()).enabled,true);assert.equal(sends.length,beforeReconnect);
await event(received({phone:pausedPhone}));await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal(sends.length,beforeReconnect+1);assert.equal((await core.one('SELECT status FROM conversations WHERE id=?',pausedChat.id)).status,'bot');
await core.setting('ceci:manualPause',true);await zapi.status();assert.equal(await core.getSetting('ceci:manualPause'),true);await core.setting('ceci:manualPause',false);
console.log('PASS reported regressions: deleted protected contact/LID starts new Ceci chat, replay blocked, confirmed reconnect activates without sending backlog, paused unassigned chat resumes on next new message, later pause preserved');
// 429 credit_balance_exhausted must not send the misleading warning at all.
modelFailure=true;const credit=received({phone:freshPhone,text:{message:'Preciso de ajuda'}});countBefore=sends.length;modelBefore=modelCalls;await event(credit);await Promise.all(globalThis.__zapiTasks.splice(0));
assert.equal(modelCalls,modelBefore+1);assert.equal(sends.length,countBefore);assert.equal((await health.productionIncident()).reason,'CECI_MODEL_CREDITS');assert.equal((await core.one('SELECT status FROM conversations WHERE id=?',freshC.id)).status,'human');assert.equal((await core.getSetting('ceci:retry:'+freshC.id)).reason,'CECI_MODEL_CREDITS');
await event(credit);await event(received({phone:freshPhone,text:{message:'Por favor'}}));await event(received({phone:'5517988880006'}));await event(received({phone:'5517988880007'}));await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal(modelCalls,modelBefore+1,'blocked provider must not be called for every contact');assert.equal(sends.length,countBefore);assert.equal((await core.one("SELECT COUNT(*) AS n FROM messages WHERE body LIKE 'A consulta está levando mais tempo%' ")).n,0);
const blocked=await (await pair.GET(new Request('https://fixture.test/api/whatsapp-web',{headers:adminHeaders}))).json();assert.equal(blocked.ceci.active,false);assert.equal(blocked.ceci.incident.reason,'CECI_MODEL_CREDITS');assert.match(blocked.ceci.blockers.join(' '),/créditos/);
const probe=()=>manage.POST(new Request('https://fixture.test/api/manage',{method:'POST',headers:adminHeaders,body:JSON.stringify({action:'testConnection',service:'openai'})}));
assert.equal((await (await probe()).json()).ok,false);assert.equal((await health.productionIncident()).reason,'CECI_MODEL_CREDITS');modelFailure=false;const beforeRecovery=sends.length;
assert.equal((await (await probe()).json()).ok,true);assert.equal(await health.productionIncident(),null);assert.equal(sends.length,beforeRecovery,'verify must never send or replay client messages');
await event(received({phone:'5517988880008'}));await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal(sends.length,beforeRecovery+1);assert.equal((await core.one('SELECT status FROM conversations WHERE id=?',freshC.id)).status,'human','recovery does not reclaim failed human queue');
console.log('PASS reported live failure: 429 credits sends no fallback, stops cross-contact retry storm, reports blocking reason, failed recovery stays blocked, successful real-model probe resumes only new contacts without customer traffic');
// Legacy incidents persist across the release and must route old failed bot rows.
await core.run('DELETE FROM settings WHERE key=?','ceci:productionIncident');await core.setting('check:ceciReply',{state:'retryable',reason:'CECI_MODEL_CREDITS',at:Date.now()});await core.run("UPDATE conversations SET status='bot' WHERE id=?",freshC.id);await health.reconcileFailedProductionConversations();assert.equal((await core.one('SELECT status FROM conversations WHERE id=?',freshC.id)).status,'human');assert.equal(sends.length,beforeRecovery+1);assert.equal((await (await probe()).json()).ok,true);
console.log('PASS legacy incident adoption: stored production failure is recognized and existing failed bot conversations go to the team silently');
const abandoned=crypto.randomUUID(),oldAt=Date.now()-120000;await core.run("INSERT INTO conversations(id,name,phone,channel,status,updated,last_inbound) VALUES(?,'Abandoned','5517988880009','whatsapp_web','bot',?,?)",abandoned,oldAt,oldAt);await core.addMessage(abandoned,'user','Oi');await core.setting('ceci:lease:'+abandoned,{expires:Date.now()+10000});await health.reconcileFailedProductionConversations();assert.equal((await core.one('SELECT status FROM conversations WHERE id=?',abandoned)).status,'bot');await core.run('DELETE FROM settings WHERE key=?','ceci:lease:'+abandoned);await health.reconcileFailedProductionConversations();assert.equal((await core.one('SELECT status FROM conversations WHERE id=?',abandoned)).status,'human');assert.equal(sends.length,beforeRecovery+1);console.log('PASS interrupted worker: abandoned inbound goes to human queue without replay; an active response lease is protected');

await event({type:'DisconnectedCallback',instanceId:instance,disconnected:true});assert.equal((await core.getSetting('whatsapp:disconnectAlert')).provider,'zapi');await event({type:'ConnectedCallback',instanceId:instance,connected:true});await Promise.all(globalThis.__zapiTasks.splice(0));assert.equal(await core.getSetting('whatsapp:disconnectAlert'),null);await zapi.disconnect();assert.equal(await core.getSetting('whatsapp:disconnectAlert'),null);
for(const route of ['../app/api/uazapi/events/route.ts','../app/api/whatsapp-web/events/route.ts'])assert.equal((await (await import(route)).POST()).status,410);
const statusText=await (await pair.GET(new Request('https://fixture.test/api/whatsapp-web',{headers:adminHeaders}))).text();for(const secret of ['fixture-instance-token','fixture-client-token','fixture-callback-secret'])assert.ok(!statusText.includes(secret));
console.log('PASS delivery: early receipts, monotonic read status, READ_BY_ME ignored, disconnect alert/reconnect, intentional logout, retired endpoints and no credentials in browser status');
sql.close();
