import {createClient} from '@libsql/client';
import {get,put,head} from '@vercel/blob';
import {schema} from '../lib/schema.js';
import {createHandler} from '../lib/handler.js';
import {normalizeRequest} from '../lib/router.js';
import {createBlobHandler} from '../lib/blob-handler.js';
let handler;
export default {async fetch(request){
  if(!handler){
    if(process.env.BLOB_READ_WRITE_TOKEN){
      handler=createBlobHandler({get,put,head});
    }else{
      const url=process.env.TURSO_DATABASE_URL||process.env.TURSO_URL;
      const authToken=process.env.TURSO_AUTH_TOKEN||process.env.TURSO_TOKEN;
      if(!url||!authToken)return Response.json({error:'Database has not been configured.'},{status:503});
      const client=createClient({url,authToken});
      let initialized;
      handler=createHandler(client,()=>initialized??=(client.batch(schema,'write').catch(e=>{initialized=undefined;throw e;})));
    }
  }
  const normalized=normalizeRequest(request);
  if(!normalized)return Response.json({error:'Invalid API route.'},{status:400});
  return handler(normalized);
}};
