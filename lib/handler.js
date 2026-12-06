import worker from './worker.js';
import {database} from './database.js';
export function createHandler(client, initialize) {
  return async function handle(request) {
    let tx;
    try {
      await initialize();
      tx=await client.transaction('write');
      const response=await worker.fetch(request,{DB:database(tx)});
      if(response.status>=500) await tx.rollback(); else await tx.commit();
      return response;
    }catch(error){
      if(tx)try{await tx.rollback()}catch{}
      console.error('SyncRide database request failed:',error.code||error.name);
      return Response.json({error:'Service temporarily unavailable. Please try again.'},{status:503,headers:{'Cache-Control':'no-store'}});
    }finally{if(tx)tx.close();}
  };
}
