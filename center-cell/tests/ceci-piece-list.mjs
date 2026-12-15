import assert from 'node:assert/strict';
import {planPieces,exactLineMatch,resolvePieces,askMissing,purchaseText} from '../lib/server/ceci-piece-list.ts';
import {matchesCatalogRequest} from '../lib/server/ceci-catalog.ts';
const plan=(...texts)=>planPieces(texts.map(body=>({role:'user',body})));
for(const sep of [', ',' e ',' + ','+','; ','\n',' / ',' ']){const rows=plan('Tela iPhone 12'+sep+'bateria iPhone 12');assert.equal(rows?.length,2,sep);assert.deepEqual(rows.map(r=>r.family),['screen','battery']);}
assert.equal(plan('telas iPhone 12, 12 Pro e Galaxy A15').length,3);
for(const r of plan('Tela, bateria e conector do A15 5G')){assert.equal(r.device,'a15');assert.deepEqual(r.qualifiers,['5g']);}
assert.deepEqual(plan('Queria consultar preço de 2 telas iPhone 12 e 1 bateria XR')[0].qualifiers,[]);
const spec=plan('tela iPhone 12 OLED, câmera frontal iPhone 12, tela Samsung A15 5G sem aro, bateria Note 11 BN5D, flex power iPhone 11');
for(const [i,good,bad] of [[0,'FRONTAL IPHONE 12 OLED','FRONTAL IPHONE 12 PRO OLED'],[0,'TELA OLED IPHONE 12','CAMERA FRONTAL OLED IPHONE 12'],[1,'CAMERA FRONTAL IPHONE 12','TELA IPHONE 12'],[2,'FRONTAL A15 5G S/ARO','FRONTAL A15 5G COM ARO'],[2,'TELA GALAXY A15 5G SEM ARO','TELA A15 4G SEM ARO'],[2,'TELA GALAXY A15 5G SEM ARO','TELA OPPO A15 5G SEM ARO'],[3,'BATERIA REDMI NOTE 11 BN5D','BATERIA REDMI NOTE 11 PRO BN5D'],[4,'FLEX POWER IPHONE 11','FLEX CARGA IPHONE 11']]){assert.equal(exactLineMatch(spec[i],good,1),true,good);assert.equal(exactLineMatch(spec[i],bad,2),false,bad);}
assert.equal(matchesCatalogRequest('tela iPhone 12','CAMERA FRONTAL IPHONE 12'),false);
const pending=plan('tela A15, bateria');assert.equal(pending[1].unclear,true);assert.equal(planPieces([{role:'assistant',body:'modelo?'},{role:'user',body:'iPhone XR'}],['bateria'])[0].device,'iphone xr');
assert.equal(planPieces([{role:'user',body:'Tela iPhone 12'},{role:'assistant',body:'Concluído.'},{role:'user',body:'obrigado'}]),null);
const ten=plan(Array.from({length:10},(_,i)=>'SKU '+(12345+i)).join('\n'));assert.equal(ten.length,10);
const read=[];const rows=await resolvePieces(ten,{active:async()=>{},deadline:Date.now()+5000,find:()=>assert.fail(),read:async(id)=>{read.push(id);if(id===12347)throw Error('ERP');return {id:id===12348?999:id,name:'Peça '+id,at:id===12349?NaN:Date.now(),priceCents:4990+id,canQuote:true,eligible:true,stock:5};}});
assert.equal(read.length,10);assert.equal(rows.length,10);assert.equal(rows.filter(r=>r.state==='confirmed').length,7);assert.deepEqual(rows[0].items.map(i=>i.unitCents),[17335]);for(const i of [2,3,4])assert.equal(rows[i].state,'unverified');
console.log('PASS list parsing, repeated model, shared model, consecutive messages, qualifiers, cross-brand and cross-category exclusion, missing model, 10 SKUs, stale/wrong/failed live reads');
const tech=plan('OLED iPhone 12, bateria XR')[0];assert.equal(exactLineMatch(tech,'FRONTAL IPHONE 12 LCD',1),false);assert.equal(exactLineMatch(tech,'FRONTAL IPHONE 12 OLED',1),true);

assert.deepEqual(plan('[Figurinha]','Frontal A34','Vcs tem?').map(p=>p.family),['screen']);
assert.equal(plan('[FiGuRiNhA]'),null);assert.equal(purchaseText('[Sticker] Bateria XR'),'Bateria XR');
assert.equal(purchaseText('capinha com figurinha do A34'),'capinha com figurinha do A34');
const stickerList=plan('[Figurinha]','frontal A34','bateria');assert.equal(stickerList.length,2);
assert.equal(askMissing(stickerList[1]),'Para qual modelo você precisa da bateria?');
assert.equal(planPieces([{role:'user',body:'A34'}],['[figurinha]','bateria'])[0].family,'battery');
