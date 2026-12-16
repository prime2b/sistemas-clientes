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

// Recreate WhatsApp bubbles with and without an assistant clarification between them.
const dialogue=(...turns)=>turns.map(t=>({role:t.startsWith('?')?'assistant':'user',body:t.replace(/^\?/,'')}));
const lord=dialogue('Bom dia','?Bom dia! Qual peça você precisa e para qual modelo?','A37','?Qual peça você precisa para o A37?','Película e capa');
const pairs=(h,p=[])=>planPieces(h,p)?.map(r=>[r.family,r.device]);
const accessories=[['film','a37'],['case','a37']];
assert.deepEqual(pairs(lord),accessories);assert.deepEqual(pairs(lord,['A37']),accessories);
for(const ts of [['A37','Película e capa'],['Película e capa','A37'],['A37','Película','Capa']])assert.deepEqual(pairs(dialogue(...ts)),accessories);
assert.deepEqual(pairs(dialogue('Película e capa','?Essas peças são para qual modelo? Se forem para aparelhos diferentes, me diga o modelo de cada uma.','A37'),['pelicula','capa']),accessories);
const retry=[...lord,...dialogue('?Sobre “película”: pode confirmar a peça e o modelo completo?','Película','A37')];
assert.deepEqual(pairs(retry,['pelicula','capa']),accessories);
assert.deepEqual(pairs([...retry.slice(0,-1),...dialogue('?Para qual modelo você precisa da película?','A37')],['pelicula','capa']),accessories);
assert.deepEqual(pairs(dialogue('Película','A37')), [['film','a37']]);
assert.deepEqual(pairs(dialogue('?Qual peça para o A37?','Capa A34'),['A37']),[['case','a34']]);
assert.deepEqual(pairs(dialogue('Película e capa','?Para qual modelo você precisa da película?','Película'),['pelicula','capa']),[['film',''],['case','']]);
assert.deepEqual(pairs(dialogue('Película e capa','?Para qual modelo você precisa da película?','Película','A37'),['pelicula','capa']),[['film','a37'],['case','']]);
assert.deepEqual(pairs(dialogue('A37 e A34','?Quais peças você precisa?','Película e capa')), [['film',''],['case','']]);
assert.deepEqual(pairs(dialogue('A37 e A34','?Quais peças você precisa?','película A37 e capa A34')), [['film','a37'],['case','a34']]);
assert.deepEqual(pairs(dialogue('A37','?Vou chamar uma atendente. Precisa de algo mais?','Película e capa')), [['film',''],['case','']]);
assert.deepEqual(pairs(dialogue('?Qual peça você precisa para o A37?','Película e capa')), [['film',''],['case','']]);
assert.deepEqual(pairs([...dialogue('A37'),{role:'agent',body:'Qual peça você precisa?'},...dialogue('Película e capa')]), [['film',''],['case','']]);
const qualified=planPieces(dialogue('Galaxy A15 5G','?Qual peça precisa?','película de cerâmica e capa de silicone'));assert.deepEqual(qualified.map(r=>r.qualifiers),[['ceramica','5g'],['silicone','5g']]);
console.log('PASS fragmented requests: model first/last, intervening questions, partial repeat, multiple devices, human and quote boundaries');

// These four names are from the synced Center Cell catalog. No sample prices
// are used for the matching test; the runtime spec checks fresh SKU reads.
const [g06,a34key]=plan('Bom dia tem frontal do moto G 06','Eo botão externo do a34');
for(const name of ['FRONTAL MOTO G06 S/A DIAMONDS','FRONTAL MOTO G06 C/A CHINA','FRONTAL MOTO G06 C/A ASUGAR PREMIUM','FRONTAL MOTO G06 S/A ASUGAR PREMIUM']){
 assert.ok(exactLineMatch(g06,name,1),name);assert.ok(matchesCatalogRequest('frontal Motorola G 06',name));
}
for(const name of ['FRONTAL MOTO G6','FRONTAL MOTO G60','FRONTAL MOTO G06 POWER','CAMERA FRONTAL MOTO G06'])assert.equal(exactLineMatch(g06,name,1),false,name);
for(const name of ['TECLA EXTERNA SAMSUNG A34','KIT DE BOTÕES EXTERNOS PARA GALAXY A34'])assert.ok(exactLineMatch(a34key,name,1),name);
for(const name of ['FLEX POWER A34','BOTÃO INTERNO A34','TECLA EXTERNA A34S','TECLA EXTERNA OPPO A34'])assert.equal(exactLineMatch(a34key,name,1),false,name);
