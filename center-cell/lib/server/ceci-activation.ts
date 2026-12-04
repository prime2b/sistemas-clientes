import * as core from './core';
import * as zapi from './zapi';
import {productionIncident} from './ceci-production-health';
import {inboxBoundary} from './zapi-inbox';

/** Runtime prerequisites, independent of historical test/first-message badges. */
export async function ceciAutomationReadiness(cfg:Record<string,any>){
 const blockers:string[]=[];
 const incident=await productionIncident();if(incident)blockers.push(incident.message);
 if(cfg.whatsappMode!=='web')return {ready:false,blockers:['Selecione a conexão do WhatsApp pela Z-API.']};
 if(!await core.secret('OPENAI_API_KEY'))blockers.push('Configure a chave da IA.');
 if(!await core.secret('MERCADOPHONE_API_KEY'))blockers.push('Configure a conexão com o MercadoPhone.');
 if(!Number((await core.one('SELECT COUNT(*) AS count FROM products'))?.count))blockers.push('Sincronize o catálogo de produtos.');
 if(!await zapi.credentialsReady())blockers.push('Complete as credenciais da Z-API.');
 if(!await zapi.webhookConfigured())blockers.push('Configure o recebimento de mensagens.');
 if(!(await zapi.connection())?.connected)blockers.push('Conecte o WhatsApp pelo QR Code.');
 else if(!(await inboxBoundary(await zapi.instanceId()))?.ready)blockers.push('Protegendo as conversas existentes do WhatsApp. Aguarde a preparação da fila.');
 return {ready:blockers.length===0,blockers,incident};
}
