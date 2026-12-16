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

const core=await import('../lib/server/core.ts'),ports=await import('../lib/server/sale-receipts.ts'),policy=await import('../lib/sale-receipts.ts');
const {parseMedia}=await import('../lib/chat-media.ts');
const actualNow=Date.now;let now=Date.UTC(2026,11,16,14,0,0);Date.now=()=>now;
const salePDF=Buffer.from('%PDF-1.7\nfixture sale receipt\n%%EOF');
let sendThrows=false, files=[],sent=[],pulls=0;
const sales=new Map(),buyers=new Map();
const makeFile=(id,saleId,extension='pdf')=>({id,origem:9,objetoId:saleId,nomeArquivo:'compra'+saleId+'.'+extension,url:'https://files.mercadophone.tech/receipts/'+saleId+'.'+extension});
const makeSale=(id,clienteId,changes={})=>({id,clienteId,status:'concluido',dataVenda:new Date(now).toISOString(),...changes});
globalThis.fetch=async(url,init)=>{
 const u=new URL(String(url));
 if(u.hostname==='platform.mercadophone.tech'){
  assert.equal(init.method,'GET');assert.equal(init.headers['X-Unit-Id'],'4046');
  if(u.pathname.endsWith('/stores'))return Response.json({stores:[{system_unit_id:4046,name:'Fixture'}]});
  if(u.pathname.endsWith('/files')){
   const page=Number(u.searchParams.get('page')),limit=Number(u.searchParams.get('limit'));
   return Response.json({page,limit,total:files.length,items:[...files].sort((a,b)=>b.id-a.id).slice((page-1)*limit,page*limit)});
  }
  if(u.pathname.endsWith('/sales'))return Response.json({page:1,limit:1,total:sales.size,items:[...sales.values()].sort((a,b)=>b.id-a.id).slice(0,1)});
  const id=Number(u.pathname.split('/').at(-1)),obj=u.pathname.includes('/sales/')?sales.get(id):buyers.get(id);
  return Response.json(obj||{}, {status:obj?200:404});
 }
 if(u.hostname==='files.mercadophone.tech'){pulls++;return new Response(salePDF,{headers:{'Content-Type':'application/pdf'}});}
 if(u.hostname==='api.z-api.io'){
  assert.match(u.pathname,/send-document\/pdf$/);
  const args=JSON.parse(init.body);
  assert.equal(args.phone,phone);assert.deepEqual(Buffer.from(args.document.split(',')[1],'base64'),salePDF);
  sent.push(args);if(sendThrows)throw Error('uncertain send');
  return Response.json({messageId:'out-'+sent.length});
 }
 throw Error('Unexpected network');
};
await core.setting('check:whatsappWeb',{provider:'zapi',instanceId:instance,connected:true,at:now});
const customerId=543,buyer={id:customerId,telefone:phone};buyers.set(customerId,buyer);
const contact=crypto.randomUUID();
await core.run("INSERT INTO conversations(id,name,phone,channel,status,customer_status,customer_id,last_inbound,updated) VALUES(?,'Fixture',?,'whatsapp_web','human','verified',?,?,?)",contact,phone,customerId,now-80000,now);
files=[makeFile(1,101)];sales.set(101,makeSale(101,customerId));
await ports.runSaleReceipts();assert.equal(sent.length,0);
assert.equal((await ports.checkSaleReceipts()).ready,1);
await assert.rejects(()=>ports.setSaleReceipts('central',false),/Confirme/);
await ports.setSaleReceipts('central',true);
now+=80000;files.push(makeFile(2,102),makeFile(3,103),makeFile(4,104),makeFile(5,105),makeFile(6,106),{...makeFile(7,107),url:'https://127.0.0.1/file.pdf'},{...makeFile(8,108),origem:2},makeFile(9,109,'txt'));
sales.set(102,makeSale(102,customerId,{dataVenda:'2026-12-16'}));sales.set(103,makeSale(103,customerId,{status:'cancelado'}));
sales.set(104,makeSale(104,55));buyers.set(55,{id:55,telefone:phone});
sales.set(105,makeSale(105,customerId));sales.set(106,makeSale(106,customerId,{dataVenda:new Date(now-90000).toISOString()}));sales.set(107,makeSale(107,customerId));
await core.addMessage(contact,'agent','Arquivo enviado pelo WhatsApp','accepted','already-native',undefined,policy.receiptAuthor,undefined,{kind:'document',mime:'application/pdf',name:'compra105.pdf',size:12,state:'ready',caption:'Recibo',saleReceiptId:105});
await ports.runSaleReceipts();
assert.deepEqual(sent.map(s=>s.fileName),['compra102.pdf']);assert.equal(pulls,1);
const row=await core.one("SELECT * FROM messages WHERE id='receipt-4046-102'");assert.equal(row.status,'accepted');assert.equal(row.conversation_id,contact);
assert.equal(parseMedia(row.media_data).saleReceiptId,102);assert.ok(objects.has('chat-media/receipt-4046-102'));
assert.equal((await ports.saleReceiptStatus()).last.review,4);
await ports.runSaleReceipts();assert.equal(sent.length,1);
files.push(makeFile(10,110));sales.set(110,makeSale(110,customerId));sendThrows=true;
await ports.runSaleReceipts();assert.equal(sent.length,2);
assert.equal((await core.one("SELECT status FROM messages WHERE id='receipt-4046-110'")).status,'unknown');
sendThrows=false;await ports.runSaleReceipts();assert.equal(sent.length,2,'cannot retry an unconfirmed send');
await ports.setSaleReceipts('mercadophone',false);files.push(makeFile(11,111));sales.set(111,makeSale(111,customerId));await ports.runSaleReceipts();assert.equal(sent.length,2);
Date.now=actualNow;sql.close();
console.log('PASS sale receipt worker: opt-in, no history replay, original PDF of completed sale to verified buyer, canceled/mismatched/unsafe/no PDF skipped, native dedup, and no resend after ambiguous transport.');
