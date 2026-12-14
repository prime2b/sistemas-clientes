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
// Compare identical bursts on the previous and current checkout. Service timings
// are controlled fixtures, not claims about the real ERP or mobile network.
const wait=ms=>new Promise(r=>setTimeout(r,ms));let ops=0,live=0,sends=0;const recipients=new Set();
class Statement{
 constructor(sql,args=[]){this.sql=sql;this.args=args;}bind(...args){return new Statement(this.sql,args);}
 async first(){ops++;await wait(2);return sqlite.prepare(this.sql).get(...this.args)||null;}
 async all(){ops++;await wait(2);return {results:sqlite.prepare(this.sql).all(...this.args)};}
 async run(){ops++;await wait(2);return {meta:{changes:Number(sqlite.prepare(this.sql).run(...this.args).changes)}};}
}
const DB={prepare:s=>new Statement(s),batch:async stmts=>{ops++;await wait(2);return stmts.map(s=>({meta:{changes:Number(sqlite.prepare(s.sql).run(...s.args).changes)}}));}};
globalThis.__ceciTestEnv={DB,OPENAI_API_KEY:'test',MERCADOPHONE_API_KEY:'test',ZAPI_INSTANCE_ID:'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',ZAPI_INSTANCE_TOKEN:'test',ZAPI_CLIENT_TOKEN:'test'};
let afterSend;
const products=new Map(Array.from({length:16},(_,i)=>[i+100,{id:i+100,nome:(i%2?'BATERIA':'TELA')+' IPHONE 12 OPCAO '+i,quantidade:20,valorVenda:40+i,excluido:0,snExibirCatalogo:1,snPeca:1,produtoDisponibilidadeId:1}]));
globalThis.fetch=async(input,init)=>{const u=new URL(String(input));await wait(5);
 if(u.pathname.endsWith('/stores'))return Response.json({stores:[{system_unit_id:4046,name:'Fixture'}]});
 if(u.pathname.endsWith('/inventory')){live++;const p=products.get(Number(u.searchParams.get('codigoProduto')));return Response.json({items:p?[p]:[],page:1,limit:100,total:p?1:0});}
 if(u.pathname.endsWith('/send-text')){sends++;recipients.add(JSON.parse(init.body).phone);if(afterSend){const f=afterSend;afterSend=null;await f();}return Response.json({id:crypto.randomUUID()});}
 throw Error('unexpected provider call');
};
const core=await import('../lib/server/core.ts');
await core.config();await core.setting('config',{...core.defaults,enabled:true,flowMode:'catalog_handoff',catalogPricing:'lojista'});await core.setting('ceci:productionIncident',{active:false});await core.setting('check:whatsappWeb',{connected:true,provider:'zapi',instanceId:'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'});await core.setting('holiday:window',{enabled:false,startsAt:0,endsAt:1});
const ids=Array.from({length:24},()=>crypto.randomUUID());
for(const [i,id] of ids.entries()){
 await core.run("INSERT INTO conversations(id,name,phone,channel,profile,status,updated,customer_status) VALUES(?,?,?,'whatsapp_web','lojista','bot',?,'verified')",id,'Fixture','55179999'+String(i).padStart(5,'0'),Date.now());
 await core.addMessage(id,'user','Tela iPhone 12, bateria iPhone 12');
}
for(const [id,p] of products)await core.run('INSERT INTO products(id,name,search,category,data,synced) VALUES(?,?,?,?,?,?)',id,p.nome,p.nome.toLowerCase(),'Pecas','{}',Date.now());
ops=0;const ms=[];const start=performance.now();await Promise.all(ids.map(async id=>{
 const t=performance.now(),reply=await core.chatReply(id);assert.ok(reply?.handoff);assert.equal(reply.result.catalog.length,16);
 for(const item of reply.result.catalog)assert.equal(item.unitCents,products.get(item.productId).valorVenda*100);
 await core.publishCeciReply(id,reply);ms.push(performance.now()-t);
}));ms.sort((a,b)=>a-b);assert.equal(live,24*16);assert.equal(sends,24*2);assert.equal(recipients.size,24);
console.log(JSON.stringify({conversations:ids.length,skuReads:live,partsSent:sends,dbOperations:ops,p50Ms:Math.round(ms[11]),p95Ms:Math.round(ms[22]),elapsedMs:Math.round(performance.now()-start)}));
assert.ok(ops<=24*80,'regression in database work per conversation');
// Ownership or a superseding inbound can change during a multipart delivery.
// The second part and handoff must never be sent for the old turn.
for(const mode of ['takeover','new-inbound']){
 const id=crypto.randomUUID();await core.run("INSERT INTO conversations(id,name,phone,channel,profile,status,updated,customer_status) VALUES(?,?,?,'whatsapp_web','lojista','bot',?,'verified')",id,'Fixture','5517999900000',Date.now());
 await core.addMessage(id,'user','Tela iPhone 12, bateria iPhone 12');const reply=await core.chatReply(id);assert.equal(reply.parts.length,2);
 const before=sends;afterSend=()=>mode==='takeover'?core.run("UPDATE conversations SET status='human' WHERE id=?",id):core.addMessage(id,'user','Troca por iPhone 13');
 await assert.rejects(core.publishCeciReply(id,reply),mode==='takeover'?/CECI_STOPPED/:/CECI_SUPERSEDED/);
 assert.equal(sends,before+1);assert.equal((await core.one("SELECT COUNT(*) AS n FROM messages WHERE id=?",'ceci-'+id+'-'+reply.target+'-handoff')).n,0);
}
console.log('PASS: 24 simultaneous buyers, exact prices, no duplicate parts; new inbound or human takeover stops remaining delivery');sqlite.close();
