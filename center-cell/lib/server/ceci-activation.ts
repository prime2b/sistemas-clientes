import * as core from './core';
import * as zapi from './zapi';
import {productionIncident} from './ceci-production-health';
import {inboxBoundary} from './zapi-inbox';

/** Runtime prerequisites, independent of historical test/first-message badges. */
export async function ceciAutomationReadiness(cfg:Record<string,any>){
 const blockers:string[]=[];
 if(cfg.whatsappMode!=='web')return {ready:false,blockers:['Selecione a conexão do WhatsApp pela Z-API.']};
 const [incident,openai,erp,catalog,credentials,webhook,connection,instance]=await Promise.all([
  productionIncident(),core.secret('OPENAI_API_KEY'),core.secret('MERCADOPHONE_API_KEY'),core.one('SELECT 1 AS present FROM products LIMIT 1'),zapi.credentialsReady(),zapi.webhookConfigured(),zapi.connection(),zapi.instanceId()
 ]);
 if(incident)blockers.push(incident.message);
 if(!openai)blockers.push('Configure a chave da IA.');
 if(!erp)blockers.push('Configure a conexão com o MercadoPhone.');
 if(!catalog?.present)blockers.push('Sincronize o catálogo de produtos.');
 if(!credentials)blockers.push('Complete as credenciais da Z-API.');
 if(!webhook)blockers.push('Configure o recebimento de mensagens.');
 if(!connection?.connected)blockers.push('Conecte o WhatsApp pelo QR Code.');
 else if(!(await inboxBoundary(instance))?.ready)blockers.push('Protegendo as conversas existentes do WhatsApp. Aguarde a preparação da fila.');
 return {ready:blockers.length===0,blockers,incident};
}
