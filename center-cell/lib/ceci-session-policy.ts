export type SessionMode='daily'|'legacy';
export const NATIVE_GREETING='Center Cell Distribuidora agradece seu contato. Como podemos ajudar?';
export const NATIVE_GREETING_AUTHOR='whatsapp-auto-greeting';
const brazilDay=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
export function businessDay(at:number){return Number.isFinite(at)&&at>0?brazilDay.format(at):'';}
const normalized=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9\s]/g,' ').replace(/\s+/g,' ').trim();
/** Match only the exact store greeting observed in the real WhatsApp logs. */
export function nativeGreeting(body:string){return normalized(body)===normalized(NATIVE_GREETING);}
export function dailyGreeting(body:string){const t=normalized(body);return /^(?:(?:oi+|ola+|oie+|opa|bom dia|boa tarde|boa noite|tudo bem|td bem|tudo bom|td bom|tudo certo|como vai)(?: |$))+$/.test(t);}
export function independentQuote(body:string){const t=normalized(body);return !/\b(?:esse|essa|aquele|aquela|isso|anterior|pedido anterior|comprovante|pix|pagamento|garantia|troca|devolucao|recibo)\b/.test(t)&&/\b(?:tela|telas|frontal|display|bateria|baterias|flex|cabo|cabos|conector|camera|tampa|kit|chave|carregador|orcamento|cotacao|acessorio|peca)\b/.test(t);}
