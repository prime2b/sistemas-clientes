/** Runs the production core against an isolated SQLite D1 adapter and mocked HTTP services. */
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {fileURLToPath} from 'node:url';
registerHooks({resolve(specifier,context,next){
 if(specifier==='cloudflare:workers')return {url:'data:text/javascript,export const env=globalThis.__ceciTestEnv;',shortCircuit:true};
 if(specifier.startsWith('.')&&context.parentURL?.startsWith('file:')){
  const u=new URL(specifier,context.parentURL);
  if(!/\.[a-z]+$/i.test(u.pathname)&&existsSync(fileURLToPath(u)+'.ts'))return next(u.href+'.ts',context);
 }
 return next(specifier,context);
}});
const sqlite=new DatabaseSync(':memory:');
for(const file of readdirSync(new URL('../drizzle/',import.meta.url)).filter(x=>x.endsWith('.sql')).sort())sqlite.exec(readFileSync(new URL('../drizzle/'+file,import.meta.url),'utf8'));
class Statement{
 constructor(sql,args=[]){this.sql=sql;this.args=args;}
 bind(...args){return new Statement(this.sql,args);}
 async all(){return {results:sqlite.prepare(this.sql).all(...this.args)};}
 async first(){return sqlite.prepare(this.sql).get(...this.args)||null;}
 async run(){return {meta:{changes:Number(sqlite.prepare(this.sql).run(...this.args).changes)}};}
}
const DB={prepare:sql=>new Statement(sql),batch:async statements=>{sqlite.exec('BEGIN');try{const result=[];for(const s of statements)result.push(await s.run());sqlite.exec('COMMIT');return result;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
globalThis.__ceciTestEnv={DB,OPENAI_API_KEY:'fixture-only',MERCADOPHONE_API_KEY:'fixture-only',ZAPI_INSTANCE_ID:'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',ZAPI_INSTANCE_TOKEN:'fixture-only',ZAPI_CLIENT_TOKEN:'fixture-client-token',ZAPI_WEBHOOK_SECRET:'fixture-webhook-secret',ZAPI_WEBHOOK_URL:'https://fixture.test/api/z-api/events'};
let script=[],sent=[],liveReads=[],modelStatus=0,modelCode="";
const raw=id=>({id,nome:id>=1000&&id<1100?'TELA IPHONE 12 QUALIDADE '+(id-999):id===2000?'TELA IPHONE 12 PRO':id===2001?'TELA IPHONE 13':id>=200?'BATERIA IPHONE '+(id-200):id===101?'FRONTAL IPHONE 15 PRO MAX SEM ARO':'CONECTOR IPHONE 15 PRO MAX',quantidade:id===1011?0:40,valorVenda:id===1012?null:id===101?199.9:35.5,excluido:0,snExibirCatalogo:1,snPeca:1,produtoDisponibilidadeId:1});
globalThis.fetch=async (input,init)=>{
 const url=new URL(String(input));
 if(url.hostname==='api.openai.com'){
  if(modelStatus)return Response.json({error:{code:modelCode}},{status:modelStatus});
  const payload=JSON.parse(init.body);const source=JSON.parse(payload.input.filter(m=>m.role==='user').at(-1).content);const channel=sqlite.prepare('SELECT c.channel FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE m.id=?').get(source.mensagemId)?.channel;assert.equal(payload.model,channel==='test'?'gpt-5.6-luna':'gpt-5.6-terra');assert.equal(payload.tool_choice,'required');assert.equal(payload.parallel_tool_calls,false);assert.match(payload.instructions,/TOM CONFIGURADO DE TESTE/);
  const next=script.shift();assert.ok(next,'unexpected model call');const call=typeof next==='function'?await next(payload):next;
  return Response.json({output:[{type:'function_call',name:call[0],call_id:crypto.randomUUID(),arguments:JSON.stringify(call[1])}],usage:{input_tokens:100,output_tokens:50}});
 }
 if(url.hostname==='platform.mercadophone.tech'){
  if(url.pathname.endsWith('/stores'))return Response.json({stores:[{system_unit_id:4046,name:'Fixture Store'}]});
  if(url.pathname.endsWith('/inventory')){const id=Number(url.searchParams.get('codigoProduto'));liveReads.push(id);return Response.json({items:[raw(id)],total:1,page:1,limit:100});}
 }
 if(url.hostname==='api.z-api.io'&&(/\/update-webhook-|\/update-notify-sent-by-me/.test(url.pathname)))return Response.json({value:true});
 if(url.hostname==='api.z-api.io'&&url.pathname.endsWith('/send-text')){sent.push(JSON.parse(init.body));return Response.json({id:crypto.randomUUID()});}
 throw new Error('Unexpected request: '+url.origin+url.pathname);
};
const core=await import('../lib/server/core.ts');
await core.setting('ceci:sessionPolicy',{mode:'legacy',updatedAt:Date.now()});
await core.setting('holiday:window',{id:'test-normal-operation',enabled:false,startsAt:0,endsAt:1,message:'Fixture'});
await core.setting('config',{...core.defaults,flowMode:'quote',sharedInbox:false,enabled:true,greeting:'FIXED_GREETING_MUST_NOT_BE_SENT',instructions:'TOM CONFIGURADO DE TESTE'});
await core.setting('check:whatsappWeb',{provider:'zapi',instanceId:'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',connected:true});
const id=crypto.randomUUID();
await core.run("INSERT INTO conversations(id,name,phone,channel,profile,status,updated,customer_status,customer_name) VALUES(?,?,?,'whatsapp_web','lojista','bot',?,'verified',?)",id,'Fixture','5511999999999',Date.now(),'Cliente');
for(const n of [101,102])await core.run('INSERT INTO products(id,name,search,category,data,synced) VALUES(?,?,?,?,?,?)',n,raw(n).nome,raw(n).nome.toLowerCase(),'Peças',JSON.stringify(raw(n)),Date.now());
const context={fatos:[],pendencia:'',proximaAcao:''};
const finish=(text='Aqui estão as opções.',next='')=>['responder_cliente',{texto:text,proximoPasso:next,contexto:context}];
async function turn(text,build){const source=await core.addMessage(id,'user',text);script=build(source);const reply=await core.chatReply(id);assert.ok(reply);await core.publishCeciReply(id,reply);assert.equal(script.length,0);return reply;}
await turn('Frontal 15 Pro Max',()=>[['buscar_catalogo',{busca:'frontal 15 Pro Max'}],['consultar_opcoes',{productIds:[101],exibirCards:true}],finish('Encontrei esta opção.','Quantas você precisa?')]);
assert.equal(sent.length,1);assert.doesNotMatch(sent[0].message,/FIXED_GREETING/);
assert.match(sent[0].message,/Quantas você precisa\?$/);
const first=await turn('Duas telas e um conector',()=>[['buscar_catalogo',{busca:'conector 15 Pro Max'}],['consultar_e_orcar',{itens:[{productId:101,quantity:2},{productId:102,quantity:1}]}],finish('Incluí as telas e o conector.')]);
assert.equal(first.card.totalCents,43530);assert.equal(first.card.items.length,2);
assert.equal((await core.one('SELECT total FROM quotes WHERE id=?',first.quoteId)).total,43530);
const second=await turn('Muda para três telas',()=>[['consultar_e_orcar',{itens:[{productId:101,quantity:3}]}],finish('Atualizei as telas e mantive o conector.')]);
assert.equal(second.card.totalCents,63520);assert.equal((await core.one('SELECT superseded_by FROM quotes WHERE id=?',first.quoteId)).superseded_by,second.quoteId);
assert.deepEqual(liveReads.slice(-2),[101,102]);
// Lookup uses escaped LIKE correctly and only this conversation.
await turn('Sobre o conector...',()=>[['consultar_historico',{busca:'conector'}],finish('Você quer alterar o conector?')]);
// Stale generated answers have no message, memory, quote or outgoing side effects.
await core.addMessage(id,'user','Preciso de quatro telas');script=[['consultar_e_orcar',{itens:[{productId:101,quantity:4}]}],finish()];
const stale=await core.chatReply(id);const before=await core.getSetting('ceci:memory:'+id);const count=sent.length;
await core.addMessage(id,'user','Na verdade cinco');
await assert.rejects(core.publishCeciReply(id,stale),/CECI_SUPERSEDED/);
assert.equal(sent.length,count);assert.deepEqual(await core.getSetting('ceci:memory:'+id),before);assert.equal(await core.one('SELECT id FROM quotes WHERE id=?',stale.quoteId),null);
script=[['consultar_e_orcar',{itens:[{productId:101,quantity:5}]}],finish('Ajustei para cinco telas.')];
const current=await core.chatReply(id);await core.publishCeciReply(id,current);
// Reported second confirmation approves the SAME quote; even a wrong model tool
// cannot issue a new quote, repeat the consent question or consult inventory again.
const quotesBeforePurchase=(await core.one('SELECT COUNT(*) AS n FROM quotes')).n,readsBeforePurchase=liveReads.length;
await turn('Confirmo, desejo finalizar a compra.',source=>[
 ['consultar_e_orcar',{itens:[{productId:101,quantity:5}]}],
 payload=>{const guard=JSON.parse(payload.input.at(-1).output);assert.equal(guard.orcamentoVigente,current.quoteId);assert.equal(guard.mensagemId,source);assert.deepEqual(payload.tools.map(t=>t.name),['encaminhar_humano']);return ['encaminhar_humano',{motivo:'compra_confirmada',resumo:'Concluir as telas e o conector.',mensagem:'Vou chamar a equipe para concluir esse pedido.',orcamentoId:current.quoteId,mensagemId:source,contexto:context}];}
]);
assert.equal((await core.one('SELECT COUNT(*) AS n FROM quotes')).n,quotesBeforePurchase);assert.equal(liveReads.length,readsBeforePurchase);
assert.equal((await core.one('SELECT status FROM conversations WHERE id=?',id)).status,'human');
const approved=await core.one("SELECT card_data FROM messages WHERE conversation_id=? AND json_valid(card_data) AND json_extract(card_data,'$.id')=?",id,current.quoteId);
assert.equal(JSON.parse(approved.card_data).status,'approved');
assert.ok(await core.one("SELECT id FROM messages WHERE conversation_id=? AND role='note' AND body LIKE '%Compra confirmada%'",id));
assert.ok((await core.getSetting('ceci:answered:'+id)).seq>0);
await core.forgetCeciMemory(id);assert.equal(await core.getSetting('ceci:memory:'+id),null);
// Exact reported dialogue: discover all three models before the first model round.
const inbound=await import('../lib/server/ceci-inbound.ts');
// Internal tests remain available while production is paused and WhatsApp is absent.
await core.setting('config',{...await core.config(),enabled:false});
await core.setting('ceci:manualPause',true);
await core.setting('check:ceciReply',{state:'production-sentinel'});
delete globalThis.__ceciTestEnv.ZAPI_INSTANCE_TOKEN;
const testId=crypto.randomUUID();
await core.run("INSERT INTO conversations(id,name,phone,channel,profile,status,updated,customer_status,customer_name) VALUES(?,?,?,'test','lojista','bot',?,'verified',?)",testId,'Validation','',''+Date.now(),'Cliente');
for(const n of [212,213,215])await core.run('INSERT INTO products(id,name,search,category,data,synced) VALUES(?,?,?,?,?,?)',n,raw(n).nome,raw(n).nome.toLowerCase(),'Peças',JSON.stringify(raw(n)),Date.now());
for(const body of ['oi','eu quero peças para minha loja','baterias para iphones','iphone 12, 13 e 15'])await core.addMessage(testId,'user',body);
const outgoing=sent.length;
script=[async payload=>{
  const candidates=payload.input.find(m=>m.role==='developer'&&m.content.startsWith('CANDIDATOS JÁ'));
  assert.ok(candidates);for(const n of [212,213,215])assert.ok(candidates.content.includes('"id":'+n));
  // A response slower than the former ~20s generation budget must still complete.
  await new Promise(resolve=>setTimeout(resolve,24_000));
  return ['consultar_opcoes',{productIds:[212,213,215],exibirCards:true}];
},finish('Encontrei estas baterias.','Quantas de cada modelo você precisa?')];
assert.equal(await inbound.processCeci(testId,{foreground:true}),true);
assert.equal(script.length,0);assert.equal(sent.length,outgoing);
assert.equal((await core.one('SELECT status FROM conversations WHERE id=?',testId)).status,'bot');
const batteryReply=await core.one("SELECT card_data FROM messages WHERE conversation_id=? AND role='assistant' ORDER BY rowid DESC LIMIT 1",testId);
assert.equal(JSON.parse(batteryReply.card_data).items.length,3);
// Interrupted after live consultation: retain progress and resume without losing the order.
await core.addMessage(testId,'user','Duas baterias do 12');
script=[['consultar_e_orcar',{itens:[{productId:212,quantity:2}]}],()=>{throw new Error('CECI_MODEL_TEMPORARY');}];
assert.equal(await inbound.processCeci(testId,{foreground:true}),false);
assert.equal(await inbound.canResumeCeciValidation(testId),true);
assert.equal((await core.one('SELECT status FROM conversations WHERE id=?',testId)).status,'bot');
const progress=await core.getSetting('ceci:progress:'+testId);assert.equal(progress.value.draft.lines[0].quantity,2);
progress.value.checkedAt=Date.now()-60_000;await core.setting('ceci:progress:'+testId,progress);
const readsBefore=liveReads.length;
script=[payload=>{assert.ok(payload.input.some(m=>m.type==='function_call_output'));return finish('Separei as duas baterias no orçamento.');}];
assert.equal(await inbound.resumeCeciValidation(testId),true);
assert.equal(liveReads.length,readsBefore+1);assert.equal(liveReads.at(-1),212);
assert.equal(await core.getSetting('ceci:progress:'+testId),null);assert.equal(await core.getSetting('ceci:retry:'+testId),null);
assert.equal(sent.length,outgoing);
// A broad price inquiry lists every exact-model SKU, not the first three or a nearby Pro model.
const catalogId=crypto.randomUUID();
await core.run("INSERT INTO conversations(id,name,phone,channel,profile,status,updated,customer_status,customer_name) VALUES(?,?,?,'test','lojista','bot',?,'verified',?)",catalogId,'Catalog','',''+Date.now(),'Cliente');
for(const n of [...Array.from({length:13},(_,i)=>1000+i),2000,2001])await core.run('INSERT INTO products(id,name,search,category,data,synced) VALUES(?,?,?,?,?,?)',n,raw(n).nome,raw(n).nome.toLowerCase(),'Peças',JSON.stringify(raw(n)),Date.now());
await core.addMessage(catalogId,'user','Sou lojista. Quero saber os valores de todas as telas para iPhone 12');
script=[payload=>{
 assert.ok(payload.input.some(message=>message.role==='developer'&&message.content.startsWith('LISTA COMPLETA CONSULTADA')));
 return finish('Encontrei as telas deste modelo.','Qual versão e quantidade você quer incluir?');
}];
const allOptions=await core.chatReply(catalogId);assert.equal(allOptions.parts.length,2);
assert.deepEqual(allOptions.parts.map(part=>part.card.items.length),[8,5]);
assert.equal(allOptions.parts.flatMap(part=>part.card.items).length,13);
assert.ok(allOptions.parts.every(part=>part.body.length<4000));
assert.ok(allOptions.parts.flatMap(part=>part.card.items).every(item=>item.productId<2000));
assert.deepEqual(allOptions.parts.flatMap(part=>part.card.items).filter(item=>item.status!=='available').map(item=>item.status).sort(),['unavailable','unconfirmed']);
assert.equal(liveReads.filter(n=>n>=1000&&n<1100).length,13);
await core.publishCeciReply(catalogId,allOptions);
assert.equal((await core.all("SELECT id FROM messages WHERE conversation_id=? AND role='assistant'",catalogId)).length,2);
assert.equal((await core.getSetting('ceci:memory:'+catalogId)).lastOptions.length,13);
assert.equal(sent.length,outgoing);
// Screenshot regression: the customer supplied model, piece and shop profile in separate turns.
const fragmentedId=crypto.randomUUID();
await core.run("INSERT INTO conversations(id,name,phone,channel,profile,status,updated,customer_status,customer_name) VALUES(?,?,?,'test','nao_identificado','bot',?,'not_found','')",fragmentedId,'Fragmented','',Date.now());
let shopEvidence='';
for(const [role,body] of [['user','iPhone 12'],['assistant','Qual peça você precisa para o iPhone 12?'],['user','tela'],['assistant','A compra da tela é para loja/assistência ou para uso próprio?'],['user','loja']])shopEvidence=await core.addMessage(fragmentedId,role,body);
script=[['definir_perfil',{perfil:'lojista',mensagemId:shopEvidence}],payload=>{
 assert.equal(JSON.parse(payload.input.at(-1).output).profile,'lojista');
 assert.ok(payload.input.some(message=>message.role==='developer'&&message.content.startsWith('LISTA COMPLETA CONSULTADA')));
 assert.match(payload.instructions,/perfil comercial: lojista/);
 return finish('Encontrei as telas para o iPhone 12.','Qual opção você prefere?');
}];
const fragmentedReply=await core.chatReply(fragmentedId);
assert.equal(fragmentedReply.parts.flatMap(part=>part.card.items).length,13);
await core.publishCeciReply(fragmentedId,fragmentedReply);
assert.equal((await core.one('SELECT profile,status FROM conversations WHERE id=?',fragmentedId)).profile,'lojista');
assert.equal((await core.one('SELECT status FROM conversations WHERE id=?',fragmentedId)).status,'bot');
// Legacy technical handoff can resume; a commercial handoff or agent response cannot.
await core.run("UPDATE conversations SET status='human' WHERE id=?",testId);
await core.addMessage(testId,'note','A Ceci não concluiu a resposta automática. timeout');
assert.equal(await inbound.canResumeCeciValidation(testId),true);
await core.addMessage(testId,'agent','Estou cuidando deste atendimento.');
assert.equal(await inbound.canResumeCeciValidation(testId),false);
assert.equal(await inbound.canResumeCeciValidation(id),false);
// Failed generation reports quota accurately and preserves isolation.
const quotaId=crypto.randomUUID();
await core.run("INSERT INTO conversations(id,name,phone,channel,profile,status,updated) VALUES(?,?,?,'test','nao_identificado','bot',?)",quotaId,'Quota','',Date.now());
await core.addMessage(quotaId,'user','Olá');modelStatus=429;modelCode='insufficient_quota';
assert.equal(await inbound.processCeci(quotaId,{foreground:true}),false);
assert.equal((await core.getSetting('ceci:retry:'+quotaId)).reason,'CECI_MODEL_QUOTA');
assert.equal((await core.getSetting('check:ceciReply')).state,'production-sentinel');
assert.equal((await core.config()).enabled,false);
assert.equal(await core.getSetting('ceci:manualPause'),true);
assert.equal(sent.length,outgoing);
modelStatus=0;globalThis.__ceciTestEnv.ZAPI_INSTANCE_TOKEN='fixture-only';
// Automatic activation respects explicit pauses and live prerequisites.
const {signature}=await import('../lib/server/integrations.ts');
const zapi=await import('../lib/server/zapi.ts');await zapi.setup();
const cfg=await core.config();cfg.enabled=false;
await core.setting('config',cfg);
await core.setting('check:whatsappWeb',{provider:'zapi',instanceId:'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',connected:true});await core.setting('zapi:inboxBoundary',{instance:'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',epoch:Date.now(),ready:true});
const policy=await import('../lib/server/ceci-policy.ts');await core.setting(policy.CECI_ACTIVATION_POLICY_KEY,{revision:policy.CECI_ACTIVATION_POLICY,at:Date.now()});
await core.setting('ceci:manualPause',true);
assert.equal(await inbound.activateCeciForInbound(cfg),false);
await core.setting('ceci:manualPause',false);
assert.equal(await inbound.activateCeciForInbound(cfg),true,'first-message and old test badges cannot block a configured connected agent');
await core.setting('erpCheck',{at:Date.now()});
await core.setting('sync',{complete:true});
await core.setting('check:whatsappWebReceived',{provider:'zapi',instanceId:'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',at:Date.now()});
for(const service of ['openai','internal'])await core.setting('check:'+service,{ok:true,fingerprint:await signature(service,cfg)});
assert.equal(await inbound.activateCeciForInbound(cfg),true);
assert.equal((await core.config()).enabled,true);
// Run the entire inbound → catalog → stored card → provider text path. No model is scripted:
// answering only the first line or asking the model to make up a price fails this test.
await core.setting('config',{...await core.config(),enabled:true,flowMode:'catalog_handoff',catalogPricing:'lojista'});
await core.setting('ceci:sessionPolicy',{mode:'daily'});
const listId=crypto.randomUUID();await core.run("INSERT INTO conversations(id,name,phone,channel,profile,status,updated,customer_status) VALUES(?,?,?,'whatsapp_web','lojista','bot',?,'verified')",listId,'Lista','5511000000000',Date.now());
const goods=new Map([[6001,['FRONTAL IPHONE 12 OLED',189.91]],[6002,['BATERIA IPHONE XR',72.38]],[6003,['FRONTAL SAMSUNG A15 5G SEM ARO',80.09]],[6004,['CAMERA FRONTAL IPHONE 12 OLED',30.41]],[6005,['FRONTAL IPHONE 12 PRO OLED',305.10]],[6006,['FRONTAL A15 4G SEM ARO',35.09]],[6007,['CONECTOR IPHONE 11',11.29]]]);
const oldFetch=globalThis.fetch;
globalThis.fetch=async (input,init)=>{const u=new URL(String(input));const sku=Number(u.searchParams.get('codigoProduto'));const v=goods.get(sku);if(v&&u.hostname==='platform.mercadophone.tech')return Response.json({items:[{...raw(sku),nome:v[0],valorVenda:v[1]}],total:1,page:1,limit:100});return oldFetch(input,init);};
for(const [sku,[name]] of goods)await core.run('INSERT INTO products(id,name,search,category,data,synced) VALUES(?,?,?,?,?,?)',sku,name,name.toLowerCase(),'Peças','{}',Date.now());
await core.addMessage(listId,'user','Oi, quanto fica tela iPhone 12 OLED, bateria XR e frontal Samsung A15 5G sem aro?');await core.addMessage(listId,'user','E um conector');
const firstList=await core.chatReply(listId);assert.ok(firstList);await core.publishCeciReply(listId,firstList);
assert.deepEqual(firstList.result.catalog.map(x=>[x.productId,x.unitCents]),[[6001,18991],[6002,7238],[6003,8009]]);
assert.equal(firstList.handoff,false);assert.ok(firstList.result.nextStep.includes('conector'));assert.ok(sent.at(-1).message.includes('189,91'));assert.ok(sent.at(-1).message.includes('72,38'));assert.ok(sent.at(-1).message.includes('80,09'));assert.doesNotMatch(sent.at(-1).message,/CAMERA|12 PRO|4G|40 unidades/i);
await core.addMessage(listId,'user','iPhone 11');const clarified=await core.chatReply(listId);await core.publishCeciReply(listId,clarified);assert.deepEqual(clarified.result.catalog.filter(x=>x.productId===6007).map(x=>x.unitCents),[1129]);assert.ok(clarified.handoff);assert.doesNotMatch(sent.at(-1).message,/189,91|72,38/);
console.log('PASS multi-piece production path: verified cent values per item in actual outgoing payload, sibling variants excluded, model clarification retains confirmed work, one handoff');
// The sticker from the reported A34 quote is a reaction, while an unverified
// fourth candidate is a private follow-up, not a price or question for the buyer.
const a34=crypto.randomUUID();await core.run("INSERT INTO conversations(id,name,phone,channel,profile,status,updated,customer_status) VALUES(?,?,?,'whatsapp_web','lojista','bot',?,'verified')",a34,'Fixture','5511000000034',Date.now());
const fixtures=[[7650088,'FRONTAL SAMSUNG A34 C/A LCD',73],[4637198,'FRONTAL SAMSUNG A34 C/A OLED DIAMONDS',198.90],[4456886,'FRONTAL SAMSUNG A34 C/A VIVID (CAIXA LARANJA) ASUGAR PREMIUM',216],[7000034,'FRONTAL SAMSUNG A34 PENDENTE',null]];
for(const [sku,name,price] of fixtures){goods.set(sku,[name,price]);await core.run('INSERT INTO products(id,name,search,category,data,synced) VALUES(?,?,?,?,?,?)',sku,name,name.toLowerCase(),'Peças','{}',Date.now());}
for(const text of ['[Figurinha]','Frontal A34','Vcs tem'])await core.addMessage(a34,'user',text);
const a34Reply=await core.chatReply(a34);assert.ok(a34Reply?.handoff);assert.deepEqual(a34Reply.result.memory.listClarifications,[]);assert.match(a34Reply.result.handoff.summary,/demais opções/);
const actual=[...a34Reply.card.items].sort((a,b)=>a.unitCents-b.unitCents).map(p=>[p.productId,p.unitCents]);
assert.deepEqual(actual,[[7650088,7300],[4637198,19890],[4456886,21600]]);
assert.ok(a34Reply.card.items.every(p=>!p.requestLabel));assert.equal(a34Reply.card.intro,'Para o A34, confirmei estas opções:');
assert.equal(a34Reply.card.closing,'Vou chamar uma atendente para continuar com você.');
const sendsBefore=sent.length;await core.publishCeciReply(a34,a34Reply);assert.equal(sent.length,sendsBefore+1);
assert.doesNotMatch(sent.at(-1).message,/figurinha|pendente|sem confirma|7000034|falta identificar|modelo completo|2\. frontal|ainda não estão reservados/i);
// Recover the old unanswered question without quoting the same three parts again.
await core.run("UPDATE conversations SET status='bot' WHERE id=?",a34);
await core.setting('ceci:memory:'+a34,{...a34Reply.result.memory,listClarifications:['[figurinha]'],pending:'[figurinha] (clarify); frontal a34 (partial)',nextAction:'Esclarecer o item pendente.'});
await core.addMessage(a34,'user','Obrigado');const recovered=await core.chatReply(a34);assert.ok(recovered.handoff);assert.equal(recovered.result.catalog,undefined);assert.doesNotMatch(recovered.body,/figurinha|R\$|modelo/i);
console.log('PASS: A34 regression — three exact prices in card and WhatsApp, one human handoff; unverified SKU only tracked internally.');
// Replay the production exchange through generations, persisted state, cards
// and the outgoing WhatsApp payload; the providers and customer are fixtures.
const a37id=crypto.randomUUID();await core.run("INSERT INTO conversations(id,name,phone,channel,profile,status,updated,customer_status) VALUES(?,?,?,'whatsapp_web','lojista','bot',?,'verified')",a37id,'Fragment fixture','5511000000037',Date.now());
for(const [sku,name,price] of [[7301,'PELÍCULA SAMSUNG GALAXY A37 CERÂMICA',15.13],[7302,'CAPA SAMSUNG GALAXY A37 SILICONE',24.19],[7303,'CAPA SAMSUNG A34 SILICONE',11.11],[7304,'FRONTAL SAMSUNG A37',222.22]]){
 goods.set(sku,[name,price]);await core.run('INSERT INTO products(id,name,search,category,data,synced) VALUES(?,?,?,?,?,?)',sku,name,name.toLowerCase(),'Peças','{}',Date.now());}
await core.addMessage(a37id,'user','Bom dia');await core.addMessage(a37id,'assistant','Bom dia! Qual peça você precisa e para qual modelo?');
await core.addMessage(a37id,'user','A37');const ask=await core.chatReply(a37id);assert.equal(ask.body,'Qual peça você precisa para o A37?');assert.equal(ask.handoff,false);await core.publishCeciReply(a37id,ask);
await core.addMessage(a37id,'user','Película e capa');const complete=await core.chatReply(a37id);assert.equal(complete.handoff,true);
assert.deepEqual(complete.card.items.map(i=>[i.productId,i.unitCents,i.requestLabel]),[[7301,1513,'película A37'],[7302,2419,'capa A37']]);
const before37=sent.length;await core.publishCeciReply(a37id,complete);await core.publishCeciReply(a37id,complete).catch(e=>assert.match(e.message,/CECI_STOPPED/));assert.equal(sent.length,before37+1);
const payload37=sent.at(-1).message;assert.match(payload37,/15,13/);assert.match(payload37,/24,19/);assert.doesNotMatch(payload37,/qual modelo|qual peça|falta identificar|pendente|A34|FRONTAL|\?/i);
assert.equal((await core.one('SELECT status FROM conversations WHERE id=?',a37id)).status,'human');
console.log('PASS A37 WhatsApp exchange: remembers model, verifies both requests, exact cents in one grouped answer and one handoff');
// A complete single-item request after a human conversation must look up the
// current model and read each price live, regardless of wording in the index.
const a14goods=[[4184733,'FRONTAL SAMSUNG A14 5G C/A ASUGAR PREMIUM',91.12],[4184757,'FRONTAL SAMSUNG A14 5G/M14 5G S/A ASUGAR PREMIUM',83.23],[4199148,'FRONTAL SAMSUNG A14 4G S/A ASUGAR PREMIUM',74.34],[7410,'CAMERA FRONTAL SAMSUNG A14',1.11],[7411,'FRONTAL OPPO A14',2.22],[7412,'FRONTAL SAMSUNG A14S',3.33],[7413,'FRONTAL SAMSUNG M14 4G',4.44]];
for(const [sku,name,price] of a14goods){goods.set(sku,[name,price]);await core.run('INSERT INTO products(id,name,search,category,data,synced) VALUES(?,?,?,?,?,?)',sku,name,name.toLowerCase(),'Peças',JSON.stringify({valorVenda:0.01}),Date.now());}
for(const [text,expected] of [['Frontal do a14',[4184733,4184757,4199148]],['Frontal do A14 4G',[4199148]]]){
 const id=crypto.randomUUID();await core.run("INSERT INTO conversations(id,name,phone,channel,profile,status,updated,customer_status) VALUES(?,?,?,'whatsapp_web','lojista','bot',?,'verified')",id,'Fixture','5511000000014',Date.now());
 await core.addMessage(id,'user','Bateria A03');await core.addMessage(id,'agent','BATERIA SAMSUNG A02S/A03/A03S');
 await core.run('UPDATE messages SET created=? WHERE conversation_id=?',Date.now()-86_400_000,id);
 await core.addMessage(id,'user',text);const reply=await core.chatReply(id);assert.ok(reply?.handoff);
 assert.deepEqual(reply.card.items.map(i=>[i.productId,i.unitCents]).sort((a,b)=>a[0]-b[0]),a14goods.filter(([sku])=>expected.includes(sku)).map(([sku,,v])=>[sku,Math.round(v*100)]));
 const before=sent.length;await core.publishCeciReply(id,reply);assert.equal(sent.length,before+1);
 for(const [sku,name] of a14goods)assert.equal(sent.at(-1).message.includes(name),expected.includes(sku));
 assert.doesNotMatch(sent.at(-1).message,/não localizei|sem estoque|40 unidades|0,01|BATERIA/i);
}
console.log('PASS A14: three actual catalog titles, exact fresh fixture prices, current-day request, explicit 4G, no false shortage or stock counts in provider payload.');
// Two WhatsApp bubbles, two unrelated brands. Listing prices are intentionally
// wrong: the customer must only receive the subsequent exact SKU prices.
const wesleyStock=[[82061,'FRONTAL MOTO G06 S/A LCD',98.21],[82062,'DISPLAY MOTOROLA G06 OLED',127.52],[82034,'TECLAS EXTERNAS POWER E VOLUME SAMSUNG A34',16.37],[82063,'FRONTAL MOTO G6',1],[82064,'FRONTAL MOTO G06 POWER',2],[82035,'FLEX BOTAO INTERNO A34',3],[82036,'TECLA EXTERNA A34S',4],[82037,'CAMERA FRONTAL MOTO G06',5]];
for(const [sku,name,price] of wesleyStock){goods.set(sku,[name,price]);await core.run('INSERT INTO products(id,name,search,category,data,synced) VALUES(?,?,?,?,?,?)',sku,name,name.toLowerCase(),'Peças','{}',Date.now());}
const wrapped=globalThis.fetch;let pageReads=0,offline=false,onlyFlex=false;const skuReads=[];
globalThis.fetch=async(input,init)=>{const u=new URL(String(input));if(u.hostname==='platform.mercadophone.tech'&&u.pathname.endsWith('/inventory')){
 if(!u.searchParams.has('codigoProduto')){pageReads++;if(offline)return Response.json({message:'offline'},{status:503});const rows=onlyFlex?[...wesleyStock.filter(([id])=>id!==82034),[4121091,'FLEX POWER SAMSUNG A34/A54']]:wesleyStock;return Response.json({items:rows.map(([id,nome])=>({id,nome,valorVenda:1})),page:1,total:rows.length,limit:300});}
 skuReads.push(Number(u.searchParams.get('codigoProduto')));}return wrapped(input,init);};
for(const mode of ['indexed','partial-index','no-index','other-part-only','offline']){
 if(mode==='partial-index')await core.run('DELETE FROM products WHERE id=82034');
 if(mode==='no-index')await core.run('DELETE FROM products WHERE id IN (82061,82062)');
 onlyFlex=mode==='other-part-only';
 if(mode==='offline'){offline=true;const name=wesleyStock[0][1];await core.run('INSERT INTO products(id,name,search,category,data,synced) VALUES(?,?,?,?,?,?)',82061,name,name.toLowerCase(),'Peças','{}',Date.now());}
 pageReads=0;skuReads.length=0;const id=crypto.randomUUID();await core.run("INSERT INTO conversations(id,name,phone,channel,profile,status,updated,customer_status) VALUES(?,?,?,'whatsapp_web','lojista','bot',?,'verified')",id,'Wesley fixture','5511000000606',Date.now());
 for(const t of ['Bom dia tem frontal do moto G 06','Eo botão externo do a34'])await core.addMessage(id,'user',t);
 const response=await core.chatReply(id);assert.ok(response?.handoff);await core.publishCeciReply(id,response);
 assert.deepEqual(response.card.items.map(i=>[i.productId,i.unitCents]).sort((a,b)=>a[0]-b[0]),mode==='offline'?[[82061,9821]]:onlyFlex?[[82061,9821],[82062,12752]]:[[82034,1637],[82061,9821],[82062,12752]]);
 assert.equal(pageReads,mode==='indexed'?0:1,mode);assert.ok(response.card.items.every(i=>skuReads.includes(i.productId)));
 const payload=sent.at(-1).message;assert.doesNotMatch(payload,/não encontrei|sem estoque|bom dia tem|eo bot|19 unidades|G06 POWER|A34S|INTERNO/i);if(offline)assert.match(payload,/não consegui confirmar.*A34/i);if(onlyFlex){assert.match(payload,/não confirmei o código de botão externo do A34/i);assert.doesNotMatch(payload,/FLEX POWER|4121091/);}
}
globalThis.fetch=wrapped;
console.log('PASS Wesley quote: two messages, exact SKUs and cents, one shared direct inventory lookup on miss; confirmed screen stays visible on a provider failure.');
sqlite.close();
console.log('PASS: production core, exact prices, memory, quotes, handoff, 24s model response, three-model discovery, resumable failure, refreshed pricing and no real sends in validation');
