// Multi-item requests are accounted for from the customer's text, never from
// the number of tool calls a dialogue model happens to produce.
export type PieceLine={label:string; family:string; device:string; qualifiers:string[]; sku?:number; unclear?:boolean};
const fold=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const clean=(s:string)=>fold(s).replace(/\b(?:ip|iph)\s*(?=\d|xr\b|xs\b)/g,'iphone ').replace(/\b(?:batt?|bat)\b/g,'bateria').replace(/\b(iphone\s*\d{1,2})\s*(?:pm|promax)\b/g,'$1 pro max').replace(/\b(pro)\s*max\b/g,'pro max').replace(/([a-z0-9])\+(?=\s|$)/g,'$1 plus').replace(/[^a-z0-9]+/g,' ').trim();
const families:Record<string,string>={
 camera:'cameras?|cam|selfie',lens:'lentes?',film:'peliculas?',case:'capinhas?|capas?',frame:'aros?|chassis|carcacas?',flex:'flex(?:ivel)?',connector:'conectores?|conector|docks?|placas? de carga|subplacas?|centro de carga',speaker:'alto[ -]?falantes?|falantes?|campainhas?|buzzer|auricular|speaker',mic:'microfones?',battery:'baterias?|battery',screen:'telas?|frontais|frontal|displays?|modulos?|lcd|oled|amoled|incell|touchscreen',cover:'tampas?|vidro traseiro',cable:'cabos?',charger:'carregadores?|carregador|fonte',adapter:'adaptadores?|adaptador',button:'botoes|botao',kit:'kits?|chaves?',adhesive:'colas?|adesivos?',vibrator:'vibra(?:call|dor)',sensor:'sensores?|sensor',tray:'gavetas?'};
const noun=Object.values(families).join('|')+'|bat|batt';
const familyMatchers=Object.entries(families).map(([key,pattern])=>[key,new RegExp('\\b(?:'+pattern+')\\b')] as const);
function family(s:string){let idx=Infinity,key='';for(const [k,re] of familyMatchers){const m=re.exec(s);if(m&&m.index<idx){idx=m.index;key=k;}}return key;}
const deviceRe=/\b(?:iphone\s*(?:1[0-9][e]?|[6-9]s?|xs|xr|x|se)(?:\s*(?:pro\s*max|pro|plus|max|mini))?|(?:itel|infinix|tecno|oppo|huawei|honor|vivo|nokia|asus|lg|realme|redmi|poco|moto(?:rola)?|galaxy|samsung|xiaomi)\s+(?:(?:redmi|galaxy|poco)\s+)?(?:(?:note|edge|zero|hot|smart|spark|nova|mi|zenfone|razr)\s*)?[a-z]{0,3}\s*\d{1,3}[a-z]?(?:\s*(?:pro\s*plus|pro\s*max|pro|ultra|plus|fe|play|power lite|power|lite|fusion|neo))?|(?:redmi\s+)?note\s*\d+[a-z]?(?:\s*(?:pro\s*plus|pro|plus))?|[asmg]\s?\d{1,3}[a-z]?(?:\s*(?:ultra|plus|fe|play|power lite|power))?|xr|xs)\b/gi;
function devices(s:string){return [...clean(s).matchAll(deviceRe)].map(m=>m[0]);}
function canonicalDevice(s:string){return clean(s).replace(/^(?:samsung\s+(?:galaxy\s+)?|galaxy\s+|moto(?:rola)?\s+(?=[ge]\d)|(?:xiaomi\s+)?redmi\s+(?=note)|xiaomi\s+(?=poco))/,'').replace(/^(xr|xs)$/,'iphone $1').replace(/\s/g,'');}
function sharedDevice(line:PieceLine){return [line.device,...line.qualifiers.filter(q=>q==='4g'||q==='5g')].filter(Boolean).join(' ');}
function deviceMatch(q:string,name:string){
 const wanted=canonicalDevice(q);if(devices(name).some(d=>canonicalDevice(d)===wanted))return true;
 // A shared SKU can list the second Apple variant without repeating “iPhone”.
 return /iphone/.test(wanted)&&/iphone/i.test(name)&&name.split('/').slice(1).some(p=>/^\s*(1\d|[6-9]|x[rs]?)(?:\s|$)/i.test(p)&&devices('iphone '+p)[0]&&canonicalDevice(devices('iphone '+p)[0])===wanted);
}
const stop=new Set('consultar confirmar ver veja seguinte cotem cotem teria lista destes desse dessa desses quero sao da pra por gentileza vai custa ta esta estao custando pode podem cotar cotacao desses destas dessa desse destas destes delas deles precisando lista lista: obrigada obg pf pfv p favor favorzinho vc vcs queria quanto peco manda mande enviar manda me diz dizer saber gostaria passar cotacoes obrigado teria teriam voces haveria manha tarde noite oi ola bom boa dia tarde noite tudo bem favor por gostaria quero preciso valor valores preco precos custa quanto custa custam cotacao orcamento cotar orcar me passa passar manda mandar tem teria voces voce qual quais queria saber consegue consegue ver para do da dos das de no na as os o a e com um uma duas dois tres unidades unidade pecas peca tambem meu minha esses estas seguintes seguinte por gentileza quanto fica fico sao saem sai ai obrigado obrigada'.split(' '));
function sourceLine(s:string):PieceLine{
 const label=s.trim().replace(/^[•*\-\s]+|^\d+[.)]\s*/,'').trim();
 const normalized=clean(label).replace(/\bs aro\b/g,'sem aro').replace(/\bc aro\b/g,'com aro'),f=family(normalized),ds=devices(label),device=ds[0]||'';
 const code=/^\s*(?:c[oó]d(?:igo)?\.?|sku)\s*[:#-]?\s*(\d+)\s*$/i.exec(label);
 if(code&&Number.isSafeInteger(Number(code[1])))return {label,family:'sku',sku:Number(code[1]),device:'',qualifiers:[]};
 let rest=normalized.replace(device||/^$/,'').replace(/^\s*(?:\d+\s*x?\s*(?=[a-z])|x\s*\d+\s+)/,'');
 if(f)rest=rest.replace(new RegExp('(?:\\b\\d+\\s*x?\\s*)?\\b(?:'+families[f]+')\\b'),' ');
 rest=rest.replace(/\b(sem|com)\s+aro\b/g,'$1aro').replace(/\btipo c\b/g,'tipoc');
 const qualifiers=rest.split(/\s+/).filter(w=>w&&!stop.has(w));
 // Never let a part name that also denotes a specification become just a wide category.
 const subtype=/\b(amoled|oled|lcd|incell|auricular|buzzer|campainha|selfie|microfone|veicular|silicone|ceramica)\b/g;
 for(const m of normalized.matchAll(subtype))if(!qualifiers.includes(m[1]))qualifiers.push(m[1]);
 const generic=['cable','charger','adapter','kit'].includes(f)&&/\b(?:usb|iphone|lightning|tipo c|type c|precisao)\b/.test(normalized);
 const partCode=f==='battery'&&qualifiers.some(w=>/^(?:bn|bm|blp|eb)[a-z0-9]*\d[a-z0-9]*$/i.test(w));
 return {label,family:f,device,qualifiers,unclear:!f||ds.length>1||(!device&&!generic&&!partCode)};
}
export function exactLineMatch(line:PieceLine,name:string,id:number){
 if(line.sku)return line.sku===id;if(line.unclear||!line.family)return false;
 const normalized=clean(name).replace(/\bs\s+aro\b/g,'sem aro').replace(/\bc\s+aro\b/g,'com aro');
 if(family(normalized)!==line.family||line.device&&!deviceMatch(line.device,name))return false;
 const words=' '+normalized.replace(/\b(sem|com) aro\b/g,'$1aro').replace(/\b(?:tipo|type) c\b/g,'tipoc')+' ';
 const aliases:Record<string,string[]>={selfie:['camera frontal'],frontal:line.family==='camera'?['selfie']:[],buzzer:['campainha'],campainha:['buzzer'],iphone:['apple'],tipoc:['usb c','type c']};
 return line.qualifiers.every(w=>[w,...(aliases[w]||[])].some(token=>words.includes(' '+token+' ')));
}
export function indexHints(line:PieceLine):string[]{
 // Coarse prefilter only. Verify full family, device and qualifiers again
 // against the fresh product name before accepting a price.
 const digit=line.device.match(/\d+/)?.[0];if(digit)return [digit];if(line.device)return [line.device.replace(/^iphone\s*/i,'').toLowerCase().trim()||'iphone'];return line.qualifiers.slice(0,1).map(w=>w==='tipoc'?'c':w);
}
// A provider's attachment label is transport metadata, never a requested SKU.
// Keep a real caption (and literal uses of the word “figurinha” in a product).
export function purchaseText(body:string){return body.split('\n').map(line=>line.replace(/^\s*\[(?:figurinha|sticker)\]\s*/iu,'')).filter(line=>line.trim()).join('\n').trim();}
export function pieceLabel(label:string){return label.replace(/^[\s•\-*]+|^\d+[.)]\s*/g,'').replace(/^e\s+(?:um(?:a)?\s+)?/i,'').replace(/[?*!\n]+/g,' ').trim().slice(0,100).replace(/\b([asmg])(\d{1,3})\b/gi,(_,l,n)=>l.toUpperCase()+n).replace(/\biphone\b/gi,'iPhone').replace(/\b(xr|xs|usb|oled|lcd|bn5d)\b/gi,s=>s.toUpperCase());}
export function askMissing(line:PieceLine){
 const label=pieceLabel(line.label);
 if(line.device&&!line.family)return 'Qual peça você precisa para o '+pieceLabel(line.device)+'?';
 if(line.family&&!line.device){
  const article=['battery','screen','camera','lens','film','case','cover','tray','adhesive'].includes(line.family)?'a':'o';
  const name=label.replace(/^(?:(?:um|uma|a|o)\s+)/i,'');
  return 'Para qual modelo você precisa d'+article+' '+name+'?';
 }
 return 'Você pode me dizer a peça e o modelo para eu cotar “'+label+'”?';
}
export function planPieces(messages:{role:string;body:string}[],pending:string[]=[]):PieceLine[]|null{
 const turn=messages.slice(messages.findLastIndex(m=>m.role!=='user')+1);
 const raw=turn.map(m=>m.body).join('\n');
 const input=purchaseText(raw);if(!input)return null;
 pending=pending.map(purchaseText).filter(Boolean);
 const f=fold(input).replace(/\b(telas?|frontal|display)\s+(baterias?)\b/g,'$1 e $2');
 const restatement=sourceLine(input);
 if(pending.length&&restatement.device&&!restatement.unclear&&restatement.family===sourceLine(pending[0]).family&&!/[;,\n+]/.test(input)&&!(/\s+e\s+/i.test(input)))return [restatement,...pending.slice(1).map(sourceLine)];
 // For clarification, only bind a model-only answer to the specific line we asked about.
 if(pending.length&&devices(input).length===1&&!family(clean(input))&&clean(input).replace(devices(input)[0],'').split(' ').every(w=>!w||['e','o','a','modelo','do','da','4g','5g'].includes(w))){
  return [sourceLine(pending[0]+' '+input.replace(/^(?:[ée] (?:o |a )?|modelo )/i,'')),...pending.slice(1).map(sourceLine)];
 }
 const joiner=new RegExp('\\s+(?:e|mais|ou)\\s+(?=(?:(?:a|o|da|do|de|para|uma?|duas?|dois|\\d+x?)\\s+)?(?:'+noun+'|iphone|samsung|galaxy|moto|redmi|poco|itel|note|[asmg]\\d|\\d{1,2}\\b))','gi');
 const groupLines=f.split(/[\n;]+/).flatMap(chunk=>{
  const header=/^\s*(.{1,42}):\s*(.+)$/.exec(chunk);
  const scope=header&&!family(clean(header[1]))&&devices(header[1]).length===1?sharedDevice(sourceLine(header[1])):'';
  const original=(scope?header![2]:chunk).replace(new RegExp('\\+\\s*(?=(?:'+noun+')\\b)','gi'),' + ');
  const segments=original.replace(/\b(cabo usb)\s*\/\s*(iphone)\b/gi,'$1 $2').split(joiner).flatMap(s=>s.split(/\s*,\s*|\s+\+\s*|\s*\/\s*(?=(?:iphone|[asmg]\d|\d{1,2}\b|bateria|tela|frontal|camera|tampa))/i));
  const flat:string[]=[];
  for(const segment of segments){
   // Two complete requests are often dictated without punctuation.
   let start=0;for(const match of fold(segment).matchAll(new RegExp('\\b(?:'+noun+')\\b','gi'))){const pos=match.index!;const before=segment.slice(start,pos);
    if(family(clean(before))&&devices(before).length&&devices(segment.slice(pos)).length&&!/\b(?:com|sem|de|da|do)\s*$/i.test(before)){flat.push(before);start=pos;}}
   const tail=segment.slice(start).trim();if(!tail)continue;
   if(flat.length&&/^(?:[45]g|(?:com|sem|c\/|s\/)\s*aro|oled|incell|amoled|original|preta?|branca?)$/i.test(tail)){flat[flat.length-1]+=' '+tail;}else flat.push(tail);
  }
  const lines=flat.map(sourceLine);
  // A trailing shared model in “tela e bateria do iPhone 12” applies to both.
  const shared=scope||(!/[+]/.test(original)&&lines.length>1&&lines.slice(0,-1).every(l=>l.family&&!l.device&&!l.qualifiers.length)&&lines.at(-1)?.device&&sharedDevice(lines.at(-1)!))||'';
  return lines.map(l=>shared&&l.family&&!l.device&&!l.sku?sourceLine(l.label+' '+shared):l);
 });
 const recent=messages.slice(0,messages.findLastIndex(m=>m.role!=='user')+1).filter(m=>m.role==='user').at(-1);
 let previous:PieceLine|undefined;const lines:PieceLine[]=[];
 for(let l of groupLines){
  if(!l.family&&!l.device&&!l.sku&&(l.qualifiers.length===0||/^(?:(?:oi|ola|bom dia|boa tarde|boa noite|td bem|tudo (?:certo|bom|bem)|blz|obg|obrigad[oa])\b[ !?,.]*)+$/i.test(l.label)||/^(?:(?:me |pode |consegue )?(?:manda|passa|mandar|passar|quero|preciso|gostaria) )?(?:(?:o|os|a) )?(?:precos?|valor(?:es)?|orcamento|cotacao|lista)(?: (?:das?|d[oe]s|dess[ae]s|seguintes|dest[ae]s|pecas|produtos|itens|abaixo|por|favor))*$/.test(clean(l.label))))continue;
  if(!l.family&&!l.sku){const prev=previous||(!lines.length&&recent?sourceLine(recent.body):undefined);
   const apple=prev?.device.match(/^iphone/i)&&/^\d{1,2}(?:\s+(?:pro|max|mini|plus))*$/i.test(clean(l.label));
   if(prev?.family&&prev.family!=='sku'&&(l.device||apple)){
    const pieceWords=clean(prev.label).replace(prev.device||/^$/,'').replace(/\b[45]g\b/g,'').trim();
    l=sourceLine(pieceWords+' '+(apple?'iPhone ':'')+l.label);
   }
  }
  lines.push(l);previous=l;
 }
 // A piece-only heading followed by device lines is a heading, not an extra request.
 if(lines.length>1&&lines[0].unclear&&lines[0].family&&!lines[0].device&&lines.slice(1).every(l=>l.family===lines[0].family&&l.device)&&groupLines[1]&&!groupLines[1].family)lines.shift();
 // A single complete part surrounded by a reaction or a standalone follow-up
 // (“Vcs tem?”) is one request, even if it arrived in several bubbles.
 const last=clean(purchaseText(turn.at(-1)?.body||''));
 const availability=/^(?:(?:vc|vcs|voce|voces) )?(?:tem|teria|teriam|tem disponivel|tem ai)$/;
 const single=lines.length===1&&!lines[0].unclear&&(raw.trim()!==input||turn.length>1&&availability.test(last));
 if(!single&&!(lines.length>=2&&lines.some(l=>l.family||l.sku)))return null;
 return [...new Map(lines.map(l=>[JSON.stringify([l.family,l.device,l.qualifiers,l.sku,l.unclear?l.label:'']),l])).values()];
}

import type {CatalogItem} from '../chat-cards.ts';
export type LookupLine={line:PieceLine;items:CatalogItem[];state:'confirmed'|'partial'|'clarify'|'not_found'|'unavailable'|'unverified';checkedAt:number};
type Verified={id:number;name:string;stock:number|null;priceCents:number|null;canQuote:boolean;eligible:boolean;at:number};
export async function resolvePieces(lines:PieceLine[],ports:{
 find:(line:PieceLine)=>Promise<{id:number;name:string}[]>;
 read:(id:number)=>Promise<Verified|null>;active:()=>Promise<void>;deadline:number
}):Promise<LookupLine[]>{
 const rows:LookupLine[]=lines.map(line=>({line,items:[],state:line.unclear?'clarify':'not_found',checkedAt:Date.now()}));
 const work=new Map<number,number[]>();const uncertain=new Set<number>();
 for(const [i,row] of rows.entries()){
  if(row.state==='clarify')continue;
  if(Date.now()>=ports.deadline){row.state='unverified';continue;}
  await ports.active();
  let hits;try{hits=row.line.sku?[{id:row.line.sku,name:''}]:await ports.find(row.line);}catch{row.state='unverified';continue;}
  for(const h of hits){if(!exactLineMatch(row.line,h.name,h.id))continue;const owners=work.get(h.id)||[];if(!owners.includes(i))owners.push(i);work.set(h.id,owners);}
 }
 // Interleave requests so one model with many variants cannot consume the entire time budget.
 const perLine=rows.map(()=>[] as number[]);for(const [id,owners] of work)perLine[owners[0]].push(id);
 const jobs:Array<[number,number[]]>=[];for(let i=0;perLine.some(l=>i<l.length);i++){for(const ids of perLine)if(i<ids.length)jobs.push([ids[i],work.get(ids[i])!]);}
 const results=new Map<number,Verified|null>();let next=0;
 async function worker(){while(next<jobs.length){const id=jobs[next++][0];if(Date.now()>=ports.deadline)break;await ports.active();try{results.set(id,await ports.read(id));}catch{results.set(id,null);}}}
 await Promise.all(Array.from({length:Math.min(6,jobs.length)},worker));await ports.active();
 for(const [id,owners] of jobs){const p=results.get(id);for(const i of owners){const r=rows[i];
  if(!p||p.id!==id||!Number.isFinite(p.at)||p.at>Date.now()||Date.now()-p.at>60000||!exactLineMatch(r.line,p.name,p.id)){uncertain.add(i);continue;}
  if(!p.canQuote||!Number.isSafeInteger(p.priceCents)||Number(p.priceCents)<=0||!Number.isFinite(p.stock)||Number(p.stock)<=0){if(p.stock===0)r.state='unavailable';else uncertain.add(i);continue;}
  r.items.push({productId:id,name:p.name,unitCents:p.priceCents,stock:p.stock,status:'available'});r.checkedAt=Math.min(r.checkedAt,p.at);
 }}
 return rows.map((r,i)=>({...r,state:r.items.length?(uncertain.has(i)?'partial':'confirmed'):uncertain.has(i)?'unverified':r.state}));
}
export function pieceFamily(s:string){return family(clean(s));}
