import handler from 'vinext/server/fetch-handler';
import {runDueAutoSync} from './lib/erp/auto-sync';
import {secret} from './lib/server/core';
import {runSaleReceipts} from './lib/server/sale-receipts';
import {cleanupExpiredUploads} from './lib/server/chat-media';
import {reconcileConnectedCeci} from './lib/server/ceci-activation';

export default {
  fetch(request:Request,env:Record<string,unknown>,ctx:ExecutionContext){return handler.fetch(request,env,ctx);},
  scheduled(_event:ScheduledEvent,env:{DB:D1Database},ctx:ExecutionContext){ctx.waitUntil(runDueAutoSync(env.DB,()=>secret('MERCADOPHONE_API_KEY')));ctx.waitUntil(cleanupExpiredUploads());ctx.waitUntil(runSaleReceipts());ctx.waitUntil(reconcileConnectedCeci().catch(()=>console.warn('ceci_connection_reconcile_pending')));}
};
