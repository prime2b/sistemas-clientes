// MercadoPhone exposes paged inventory, not a text-search endpoint. Scan once
// per group of misses. A partial read is never evidence of an absent product.
import type {Page} from './mercadophone.ts';
export async function discoverCatalogNames(matches:((name:string,id:number)=>boolean)[],page:(n:number,signal:AbortSignal)=>Promise<Page>,deadline:number,active:()=>Promise<void>){
 const hits=new Map<number,{id:number;name:string}>(),seen=new Set<number>();let complete=false;
 const left=Math.min(4500,Math.floor(deadline-Date.now()));
 if(left<=0||!matches.length)return {hits:[],complete};
 const signal=AbortSignal.timeout(left),limit=300,maxPages=32;
 const read=async(n:number)=>{try{return await page(n,signal);}catch{return null;}};
 let total:number|undefined;
 for(let n=1;n<=maxPages&&!signal.aborted;){
  await active();
  const width=Math.min(n===1?1:3,maxPages-n+1,Math.max(1,Math.ceil((total||0)/limit)-n+1));
  const pages=await Promise.all(Array.from({length:width},(_,i)=>read(n+i)));
  let end=false,unstable=false;
  for(const [i,p] of pages.entries()){
   if(!p||p.page!==n+i||p.limit!==limit||!Number.isSafeInteger(p.total)||p.total<0||!Array.isArray(p.items)||p.items.length>limit){unstable=true;continue;}
   if(total!==undefined&&p.total!==total)unstable=true;total??=p.total;
   for(const row of p.items){const id=row.id,name=String(row.nome||row.aparelhoDescricao||'').trim();
    if(typeof id!=='number'||!Number.isSafeInteger(id)||id<=0||seen.has(id)||!name){unstable=true;continue;}
    seen.add(id);if(matches.some(test=>test(name,id)))hits.set(id,{id,name});
   }
   if(p.items.length<limit)end=true;
  }
  if(unstable)break;
  if(end){complete=seen.size===total;break;}
  n+=width;
 }
 return {hits:[...hits.values()],complete};
}
