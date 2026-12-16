// Multi-item requests are accounted for from the customer's text, never from
// the number of tool calls a dialogue model happens to produce.
export type PieceLine={label:string; family:string; device:string; qualifiers:string[]; sku?:number; unclear?:boolean; modelChoices?:string[]};
const fold=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const audioWords=(s:string)=>s.replace(/\bcamp(?:anhia|aninha|ainia|a[ií]nha)s?\b/g,'campainha').replace(/\bauto[ -]+falantes?\b/g,'alto falante').replace(/\bviva[ -]+voz\b/g,'externo');
const clean=(s:string)=>audioWords(fold(s)).replace(/\b(g)[ -]+(\d{1,3})(?=[a-z]?\b)/g,'$1$2').replace(/\b([cs])\s*\/\s*(?:aro|a)\b/g,(_,side)=>side==='c'?'com aro':'sem aro').replace(/\b(?:ip|iph)\s*(?=\d|xr\b|xs\b)/g,'iphone ').replace(/\b(?:batt?|bat)\b/g,'bateria').replace(/\b(iphone\s*\d{1,2})\s*(?:pm|promax)\b/g,'$1 pro max').replace(/\b(pro)\s*max\b/g,'pro max').replace(/([a-z0-9])\+(?=\s|$)/g,'$1 plus').replace(/[^a-z0-9]+/g,' ').trim();
const families:Record<string,string>={
 camera:'cameras?|cam|selfie',lens:'lentes?',film:'peliculas?',case:'capinhas?|capas?',frame:'aros?|chassis|carcacas?',flex:'flex(?:ivel)?',connector:'conectores?|conector|docks?|placas? de carga|subplacas?|centro de carga',speaker:'alto[ -]?falantes?|falantes?|campainhas?|buzzer|auricular|speaker|loudspeaker|ringer|earpiece',mic:'microfones?',battery:'baterias?|battery',screen:'telas?|frontais|frontal|displays?|modulos?|lcd|oled|amoled|incell|touchscreen',cover:'tampas?|vidro traseiro',cable:'cabos?',charger:'carregadores?|carregador|fonte',adapter:'adaptadores?|adaptador',button:'botoes|botao|teclas?',kit:'kits?|chaves?',adhesive:'colas?|adesivos?',vibrator:'vibra(?:call|dor)',sensor:'sensores?|sensor',tray:'gavetas?'};
const noun=Object.values(families).join('|')+'|bat|batt';
const familyMatchers=Object.entries(families).map(([key,pattern])=>[key,new RegExp('\\b(?:'+pattern+')\\b')] as const);
function family(s:string){if(/^kit (?:de )?(?:botoes|botao|teclas?)\b/.test(s))return 'button';let idx=Infinity,key='';for(const [k,re] of familyMatchers){const m=re.exec(s);if(m&&m.index<idx){idx=m.index;key=k;}}return key;}
const deviceRe=/\b(?:iphone\s*(?:1[0-9][e]?|[6-9]s?|xs|xr|x|se)(?:\s*(?:pro\s*max|pro|plus|max|mini))?|(?:itel|infinix|tecno|oppo|huawei|honor|vivo|nokia|asus|lg|realme|redmi|poco|moto(?:rola)?|galaxy|samsung|xiaomi)\s+(?:(?:redmi|galaxy|poco)\s+)?(?:(?:note|edge|zero|hot|smart|spark|nova|mi|zenfone|razr)\s*)?[a-z]{0,3}\s*\d{1,3}[a-z]?(?:\s*(?:pro\s*plus|pro\s*max|pro|ultra|plus|fe|play|power lite|power|lite|fusion|neo))?|(?:redmi\s+)?note\s*\d+[a-z]?(?:\s*(?:pro\s*plus|pro|plus))?|[asmg]\s?\d{1,3}[a-z]?(?:\s*(?:ultra|plus|fe|play|power lite|power))?|xr|xs)\b/gi;
function devices(s:string){return [...clean(s).matchAll(deviceRe)].map(m=>m[0]);}
function canonicalDevice(s:string){return clean(s).replace(/^(?:samsung\s+(?:galaxy\s+)?|galaxy\s+|moto(?:rola)?\s+(?=[ge]\d)|(?:xiaomi\s+)?redmi\s+(?=note)|xiaomi\s+(?=poco))/,'').replace(/^(xr|xs)$/,'iphone $1').replace(/\s/g,'');}
function sharedDevice(line:PieceLine){return [line.device,...line.qualifiers.filter(q=>q==='4g'||q==='5g')].filter(Boolean).join(' ');}
function deviceMatch(q:string,name:string){
 const wanted=canonicalDevice(q);if(devices(name).some(d=>canonicalDevice(d)===wanted))return true;
 // A shared SKU can list the second Apple variant without repeating “iPhone”.
 return /iphone/.test(wanted)&&/iphone/i.test(name)&&name.split('/').slice(1).some(p=>/^\s*(1\d|[6-9]|x[rs]?)(?:\s|$)/i.test(p)&&devices('iphone '+p)[0]&&canonicalDevice(devices('iphone '+p)[0])===wanted);
}
const stop=new Set('pro pros consultar confirmar ver veja seguinte cotem cotem teria lista destes desse dessa desses quero sao da pra por gentileza vai custa ta esta estao custando pode podem cotar cotacao desses destas dessa desse destas destes delas deles precisando lista lista: obrigada obg pf pfv p favor favorzinho vc vcs queria quanto peco manda mande enviar manda me diz dizer saber gostaria passar cotacoes obrigado teria teriam voces haveria manha tarde noite oi ola bom boa dia tarde noite tudo bem favor por gostaria quero preciso valor valores preco precos custa quanto custa custam cotacao orcamento cotar orcar me passa passar manda mandar tem teria voces voce qual quais queria saber consegue consegue ver para do da dos das de no na as os o a e com um uma duas dois tres unidades unidade pecas peca tambem meu minha esses estas seguintes seguinte por gentileza quanto fica fico sao saem sai ai obrigado obrigada'.split(' '));
function sourceLine(s:string):PieceLine{
 const plain=s.trim().replace(/^(?:bom dia|boa tarde|boa noite|oi|ola)\b[\s,.!?-]*/i,'').replace(/^(?:vcs? |voces? )?(?:tem|teria|teriam)\s+/i,'').replace(/^(?:eo|ea|e o|e a)\s+(?=\S)/i,'').trim();
 const label=(plain&&family(clean(plain))?plain:s).trim().replace(/^[•*\-\s]+|^\d+[.)]\s*/,'').trim();
 const normalized=clean(label).replace(/\bs aro\b/g,'sem aro').replace(/\bc aro\b/g,'com aro'),f=family(normalized),ds=devices(label),device=ds[0]||'';
 const code=/^\s*(?:c[oó]d(?:igo)?\.?|sku)\s*[:#-]?\s*(\d+)\s*$/i.exec(label);
 if(code&&Number.isSafeInteger(Number(code[1])))return {label,family:'sku',sku:Number(code[1]),device:'',qualifiers:[]};
 let rest=normalized.replace(device||/^$/,'').replace(/^\s*(?![45]g\b)(?:\d+\s*x?\s*(?=[a-z])|x\s*\d+\s+)/,'');
 if(f)rest=rest.replace(new RegExp('(?:\\b\\d+\\s*x?\\s*)?\\b(?:'+families[f]+')\\b'),' ');
 rest=rest.replace(/\b(sem|com)\s+aro\b/g,'$1aro').replace(/\btipo c\b/g,'tipoc');
 const qualifiers=rest.split(/\s+/).filter(w=>w&&!stop.has(w));
 // Never let a part name that also denotes a specification become just a wide category.
 const subtype=/\b(amoled|oled|lcd|incell|auricular|earpiece|loudspeaker|ringer|buzzer|campainha|selfie|microfone|veicular|silicone|ceramica)\b/g;
 for(const m of normalized.matchAll(subtype))if(!qualifiers.includes(m[1]))qualifiers.push(m[1]);
 const generic=['cable','charger','adapter','kit'].includes(f)&&/\b(?:usb|iphone|lightning|tipo c|type c|precisao)\b/.test(normalized);
 const partCode=f==='battery'&&qualifiers.some(w=>/^(?:bn|bm|blp|eb)[a-z0-9]*\d[a-z0-9]*$/i.test(w));
 return {label,family:f,device,qualifiers,unclear:!f||ds.length>1||(!device&&!generic&&!partCode)};
}
// A Galaxy catalog title may say SAMSUNG, GALAXY or only A14. The device
// identity and part family determine compatibility, never the literal brand token.
const galaxyModel=(s:string)=>/^[asm]\d{1,3}[a-z]?(?:ultra|plus|fe)?$/.test(canonicalDevice(s));
export function structuredCatalogRequest(query:string):PieceLine|null{
 const text=purchaseText(query).replace(/\b(?:em estoque|à pronta entrega|por acaso|dispon[ií]ve(?:l|is)|pra mim)\b/gi,' ').trim();
 if(!text||parseGroup(text).length!==1)return null;
 const line=sourceLine(text);const supported=line.family==='screen'&&(galaxyModel(line.device)||/^[ge]\d{1,3}[a-z]?(?:play|power|plus|lite)?$/.test(canonicalDevice(line.device)))||line.family==='button';
 return supported&&line.device&&!line.unclear?line:null;
}
function galaxyNetworkMatches(device:string,name:string,network:string){
 const title=clean(name),spans=[...title.matchAll(deviceRe)],key=canonicalDevice(device);
 return spans.some((m,i)=>canonicalDevice(m[0])===key&&
  new RegExp('\\b'+network+'\\b').test(title.slice(m.index+m[0].length,spans[i+1]?.index)));
}
export function exactLineMatch(line:PieceLine,name:string,id:number){
 if(line.sku)return line.sku===id;if(line.unclear||!line.family)return false;
 const normalized=clean(name).replace(/\bs\s+aro\b/g,'sem aro').replace(/\bc\s+aro\b/g,'com aro');
 if(line.family==='button'&&/\bextern[oa]s?\b/.test(clean(line.label))&&/\b(?:flex|fpc|flat|biometria|digital|intern[oa]s?)\b/.test(normalized))return false;
 if(family(normalized)!==line.family||line.device&&!deviceMatch(line.device,name))return false;
 const words=' '+normalized.replace(/\b(sem|com) aro\b/g,'$1aro').replace(/\b(?:tipo|type) c\b/g,'tipoc')+' ';
 if(line.family==='speaker'){
  const ear=/\b(?:auricular|earpiece|interno)\b/,external=/\b(?:campainhas?|buzzer|extern[oa]|loudspeaker|ringer)\b/;
  if(ear.test(normalized)&&!ear.test(clean(line.label)))return false;
  if(external.test(clean(line.label))&&!external.test(normalized))return false;
 }
 const audioAliases=['buzzer','campainha','campainhas','externo','externa','loudspeaker','ringer'];
 const aliases:Record<string,string[]>={earpiece:['auricular','interno'],auricular:['earpiece','interno'],interno:['earpiece','auricular'],loudspeaker:audioAliases,ringer:audioAliases,externo:audioAliases,externa:audioAliases,selfie:['camera frontal'],frontal:line.family==='camera'?['selfie']:[],buzzer:audioAliases,campainha:audioAliases,iphone:['apple'],tipoc:['usb c','type c']};
 return line.qualifiers.every(w=>line.family==='button'&&/^extern[oa]s?$/.test(w)?/\bextern[oa]s?\b/.test(normalized):line.family==='screen'&&galaxyModel(line.device)&&/^[45]g$/.test(w)?galaxyNetworkMatches(line.device,name,w):[w,...(aliases[w]||[])].some(token=>words.includes(' '+token+' ')));
}
export function indexHints(line:PieceLine):string[]{
 // Coarse prefilter only. Verify full family, device and qualifiers again
 // against the fresh product name before accepting a price.
 const digit=line.device.match(/\d+/)?.[0];if(digit)return [digit];if(line.device)return [line.device.replace(/^iphone\s*/i,'').toLowerCase().trim()||'iphone'];return line.qualifiers.slice(0,1).map(w=>w==='tipoc'?'c':w);
}
// A provider's attachment label is transport metadata, never a requested SKU.
// Keep a real caption (and literal uses of the word “figurinha” in a product).
export function purchaseText(body:string){return body.split('\n').map(line=>line.replace(/^\s*\[(?:figurinha|sticker)\]\s*/iu,'')).filter(line=>line.trim()).join('\n').trim();}
export function pieceLabel(label:string){return label.replace(/^[\s•\-*]+|^\d+[.)]\s*/g,'').replace(/^e\s+(?:um(?:a)?\s+)?/i,'').replace(/[?*!\n]+/g,' ').trim().slice(0,100).replace(/\b(moto|motorola)\s+g[ -]*(\d{1,3})\b/gi,(_,b,n)=>(b.toLowerCase()==='moto'?'Moto':'Motorola')+' G'+n).replace(/\bbotao\b/gi,'botão').replace(/\bbotoes\b/gi,'botões').replace(/\b([asmg])(\d{1,3})\b/gi,(_,l,n)=>l.toUpperCase()+n).replace(/\bpeliculas?\b/gi,s=>s.endsWith('s')?'películas':'película').replace(/\biphone\b/gi,'iPhone').replace(/\b(xr|xs|usb|oled|lcd|bn5d)\b/gi,s=>s.toUpperCase());}
export function askMissing(line:PieceLine){
 const label=pieceLabel(line.label);
 if(line.modelChoices?.length)return 'Você citou '+line.modelChoices.map(pieceLabel).join(' e ')+'. Para qual deles você quer '+label+'?';
 if(line.device&&!line.family)return 'Qual peça você precisa para o '+pieceLabel(line.device)+'?';
 if(line.family&&!line.device){
  const article=['battery','screen','camera','lens','film','case','cover','tray','adhesive'].includes(line.family)?'a':'o';
  const name=label.replace(/^(?:(?:um|uma|a|o)\s+)/i,'');
  return 'Para qual modelo você precisa d'+article+' '+name+'?';
 }
 return 'Você pode me dizer a peça e o modelo para eu cotar “'+label+'”?';
}
type PieceMessage={role:string;body:string;card_data?:string};
function parseGroup(input:string):PieceLine[]{
 const f=audioWords(fold(input)).replace(/\b(telas?|frontal|display)\s+(baterias?)\b/g,'$1 e $2');
 const joiner=new RegExp('\\s+(?:e|mais|ou)\\s+(?=(?:(?:a|o|da|do|de|para|uma?|duas?|dois|\\d+x?)\\s+)?(?:'+noun+'|iphone|samsung|galaxy|moto|redmi|poco|itel|note|[asmg]\\d|\\d{1,2}\\b))','gi');
 return f.split(/[\n;]+/).flatMap(chunk=>{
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
}

const greeting=/^(?:oi|ola|bom dia|boa tarde|boa noite|tudo bem|td bem|vcs tem|voce tem|tem ai|por favor)$/;
const justDevice=(r:PieceLine)=>!!r.device&&!r.family&&!r.sku&&devices(r.label).length===1&&r.qualifiers.every(w=>['modelo','aparelho','eh','essa','esse','os','ambos','ambas','4g','5g'].includes(w));
const justPart=(r:PieceLine)=>!!r.family&&!r.device&&!r.sku&&!!r.unclear;
const normalizedRows=(rows:PieceLine[])=>rows.filter(r=>!greeting.test(clean(r.label)));
// Only independent price inquiries may temporarily leave the unclaimed sales queue.
export function catalogFollowupLines(body:string):PieceLine[]|null{
 const text=purchaseText(body);
 if(!text||/\b(?:atendente|atendimento humano|pessoa|equipe|garantia|troca|defeito|problema|reclamacao|devolucao|estorno|nao|confirmo|fechado|fico com|vou levar|pode mandar|manda entregar|separ\w*|reserv\w*|compr\w*|pedid[oa]s?|entreg\w*|retir\w*|pag\w*|pix|frete|boleto|comprovante|desconto|essa|esse|essas|esses|aquela|aquele|primeir[ao]|segund[ao])\b/.test(clean(text)))return null;
 const value=clean(text);
 if(/\b(?:manda|mandar|traz|trazer|envi[ae]|enviar|levar|fecha|fechar|confirma|confirmar)\b/.test(value)&&!/\b(?:precos?|valor(?:es)?|cotacao|orcamento|opcoes|disponibilidade|lista)\b/.test(value))return null;
 const rows=normalizedRows(parseGroup(text));
 return rows.length&&rows.every(r=>r.sku||r.family&&(r.device||!r.qualifiers.length))?distinct(rows):null;
}
const distinct=(rows:PieceLine[])=>[...new Map(rows.map(r=>[JSON.stringify([r.family,canonicalDevice(r.device),r.qualifiers,r.sku,r.unclear?clean(r.label):'']),r])).values()];
function collecting(m:PieceMessage){
 if(m.role!=='assistant'||m.card_data||!m.body.includes('?')||m.body.length>650)return false;
 const text=clean(m.body);
 return /\b(?:pecas?|modelos?|aparelhos?|acessorios?|componente|tela|bateria|pelicula|capa)\b/.test(text)&&/\b(?:qual|quais|confirma|confirmar|diz|dizer|informa|informar|precisa|procura|seria|mesmo modelo)\b/.test(text)&&!/(?:R\$|\bCód\.|atendente|encaminh|orçamento #)/i.test(m.body);
}
function withModel(r:PieceLine,d:PieceLine){return sourceLine(r.label+' '+sharedDevice(d));}
function openFragments(messages:PieceMessage[]){
 const last=messages.findLastIndex(m=>m.role!=='user'),previous:PieceLine[][]=[];
 let i=last;
 // Never cross a quote, a human reply or an unrelated bot turn. Only a
 // customer's own words are allowed to supply a model or a part.
 for(let steps=0;steps<3&&i>=0&&collecting(messages[i]);steps++){
  const end=i;while(i>0&&messages[i-1].role==='user')i--;
  const rows=normalizedRows(parseGroup(purchaseText(messages.slice(i,end).map(m=>m.body).join('\n'))));
  if(!rows.length||rows.some(r=>!justDevice(r)&&!justPart(r)))break;
  previous.push(rows);i--;
 }
 return {previous,question:last<0?undefined:messages[last]};
}
function splitOrder(messages:PieceMessage[],current:PieceLine[],pending:string[]):PieceLine[]|null{
 const rows=normalizedRows(current);
 if(!rows.length)return null;
 // An explicit part + model answers an outstanding device-only question,
 // including an explicitly different model; never override that model.
 if(pending.length&&pending.map(sourceLine).every(justDevice)&&rows.every(r=>r.family&&r.device&&!r.unclear))return distinct(rows);
 if(rows.some(r=>!justDevice(r)&&!justPart(r)))return null;
 const parts=rows.filter(justPart),models=rows.filter(justDevice);
 const {previous,question}=openFragments(messages);
 const waiting=pending.map(sourceLine),waitingParts=waiting.filter(justPart);
 const previousModels=previous.flat().filter(justDevice);
 const previousParts=previous.find(block=>block.some(justPart))?.filter(justPart)||[];
 const contextModels=previousModels.length?previousModels:waiting.filter(justDevice);
 const byDevice=(list:PieceLine[])=>[...new Map(list.map(r=>[canonicalDevice(r.device)+'|'+r.qualifiers.filter(q=>q==='4g'||q==='5g').join(','),r])).values()];
 const scope=byDevice(models.length?models:contextModels);
 const joint=!!question&&/são (?:todas? |todas as peças |todos? )?para (?:qual|o mesmo) modelo/i.test(question.body);
 if(!scope.length){
  // A customer may repeat the part and send the missing model in their next
  // bubble. Keep the request open instead of classifying it as a failed reply.
  if(parts.length&&waitingParts.length&&parts.every(r=>waitingParts.some(w=>w.family===r.family))){
   return distinct([...parts,...waitingParts.filter(w=>!parts.some(r=>r.family===w.family&&r.qualifiers.join(' ')===w.qualifiers.join(' ')))]);
  }
  return null;
 }
 // Separate incomplete declarations of different models never establish which
 // phone goes with which accessory. Ask for an explicit association.
 if(scope.length>1){
  const missing=distinct(parts.length?parts:waitingParts.length?waitingParts:previousParts);
  return missing.length?missing.map(r=>({...r,modelChoices:scope.map(sharedDevice)})):null;
 }
 const model=scope[0];
 const samePrior=byDevice(contextModels).length===1&&canonicalDevice(contextModels[0].device)===canonicalDevice(model.device)&&sharedDevice(contextModels[0])===sharedDevice(model);
 const previouslyTogether=samePrior&&previous.some(block=>waitingParts.length>1&&waitingParts.every(w=>block.some(r=>r.family===w.family&&r.qualifiers.join(' ')===w.qualifiers.join(' '))));
 if(parts.length){
  const requested=distinct(parts);
  const resolved=requested.map(r=>withModel(r,model));
  // A repeated line answers its own pending question. Preserve the other
  // requested items, and share the model only when the prior exchange proves it.
  const others=waiting.filter(w=>!justDevice(w)&&!requested.some(r=>r.family===w.family&&r.qualifiers.join(' ')===w.qualifiers.join(' ')));
  return distinct([...resolved,...others.map(w=>previouslyTogether&&justPart(w)?withModel(w,model):w)]);
 }
 if(models.length&&waitingParts.length){
  const both=previouslyTogether||joint||/\b(?:amb[oa]s|(?:os|as) (?:dois|duas))\b/i.test(messages.at(-1)?.body||'');
  // Keep this safeguard for legacy clarifications that asked about only one line.
  return waiting.map((w,i)=>justPart(w)&&(both||i===0)?withModel(w,model):w).filter(w=>!justDevice(w));
 }
 if(models.length&&previousParts.length)return distinct(previousParts.map(w=>withModel(w,model)));
 if(models.length===1&&!pending.length&&(!question||collecting(question)))return [model];
 return null;
}
export function planPieces(messages:PieceMessage[],pending:string[]=[]):PieceLine[]|null{
 const turn=messages.slice(messages.findLastIndex(m=>m.role!=='user')+1);
 const raw=turn.map(m=>m.body).join('\n');
 const input=purchaseText(raw);if(!input)return null;
 pending=pending.map(purchaseText).filter(Boolean);
 const groupLines=parseGroup(input);
 const split=splitOrder(messages,groupLines,pending);
 if(split)return split;
 const restatement=sourceLine(input);
 if(pending.length&&restatement.device&&!restatement.unclear&&restatement.family===sourceLine(pending[0]).family&&!/[;,\n+]/.test(input)&&!(/\s+e\s+/i.test(input)))return [restatement,...pending.slice(1).map(sourceLine)];
 // For clarification, only bind a model-only answer to the specific line we asked about.
 if(pending.length&&devices(input).length===1&&!family(clean(input))&&clean(input).replace(devices(input)[0],'').split(' ').every(w=>!w||['e','o','a','modelo','do','da','4g','5g'].includes(w))){
  return [sourceLine(pending[0]+' '+input.replace(/^(?:[ée] (?:o |a )?|modelo )/i,'')),...pending.slice(1).map(sourceLine)];
 }
 const recent=messages.slice(0,messages.findLastIndex(m=>m.role!=='user')+1).filter(m=>m.role==='user').at(-1);
 let previous:PieceLine|undefined;const lines:PieceLine[]=[];
 for(let l of groupLines){
  if(!l.family&&!l.device&&!l.sku&&!/^\d{1,2}(?:\s+(?:pro|max|mini|plus))*$/i.test(clean(l.label))&&(l.qualifiers.length===0||/^(?:(?:oi|ola|bom dia|boa tarde|boa noite|td bem|tudo (?:certo|bom|bem)|blz|obg|obrigad[oa])\b[ !?,.]*)+$/i.test(l.label)||/^(?:(?:me |pode |consegue )?(?:manda|passa|mandar|passar|quero|preciso|gostaria) )?(?:(?:o|os|a) )?(?:precos?|valor(?:es)?|orcamento|cotacao|lista)(?: (?:das?|d[oe]s|dess[ae]s|seguintes|dest[ae]s|pecas|produtos|itens|abaixo|por|favor))*$/.test(clean(l.label))))continue;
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
 const single=lines.length===1&&!lines[0].unclear&&(raw.trim()!==input||turn.length>1&&availability.test(last)||(lines[0].family==='speaker'||lines[0].family==='button'||lines[0].family==='screen'&&/^(?:moto(?:rola)? )?[ge]\s*\d/i.test(lines[0].device))&&!!catalogFollowupLines(input));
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
