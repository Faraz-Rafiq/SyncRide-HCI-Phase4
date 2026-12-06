import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { database } from './database.js';
import { schema } from './schema.js';
import worker from './worker.js';

const MAX_BYTES = 8 * 1024 * 1024;
const path = 'database/syncride.sqlite';
const unavailable = (detail='conflict') => Response.json({error:'Service temporarily unavailable. Please try again. ('+detail+')'},{status:503,headers:{'Cache-Control':'no-store'}});
const conflict = e => e?.name === 'BlobPreconditionFailedError' || /already exists|precondition failed/i.test(e?.message || '');

// Isolate each request in a real SQLite transaction, then atomically publish
// the updated file using the private blob's ETag. Never depend on a warm function.
export function createBlobHandler({get,put,head}) {
  return async function handle(request) {
    for(let attempt=0; attempt<5; attempt++){
      let dir, db, initial, stage='read';
      try {
        const snapshot = await get(path,{access:'private',useCache:false});
        if(snapshot && (snapshot.statusCode!==200 || !snapshot.blob.etag || snapshot.blob.size>MAX_BYTES)) throw new Error('Invalid database snapshot');
        initial = snapshot ? Buffer.from(await new Response(snapshot.stream).arrayBuffer()) : null;
        if(initial && initial.length>MAX_BYTES) throw new Error('Database size limit');
        stage='sqlite';dir=mkdtempSync(join(tmpdir(),'syncride-'));
        const file=join(dir,'db.sqlite');
        if(initial) writeFileSync(file,initial);
        db=new DatabaseSync(file);
        db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=DELETE; BEGIN IMMEDIATE;');
        if(!initial) for(const sql of schema) db.exec(sql);
        const adapter=database({
          execute({sql,args}){
            const prepared=db.prepare(sql);
            if(/^\s*(SELECT|PRAGMA|WITH)\b/i.test(sql)) return {rows:prepared.all(...args),rowsAffected:0};
            const result=prepared.run(...args);
            return {rows:[],rowsAffected:Number(result.changes),lastInsertRowid:Number(result.lastInsertRowid)};
          }
        });
        const response=await worker.fetch(request.clone(),{DB:adapter});
        if(response.status>=500){db.exec('ROLLBACK');return response;}
        db.exec('COMMIT');
        db.close();db=null;
        const updated=readFileSync(file);
        if(updated.length>MAX_BYTES) throw new Error('Database size limit');
        if(!initial || !updated.equals(initial)){
          try {
            stage='write';
            let etag=snapshot?.blob.etag;
            if(etag && head){
              const metadata=await head(path);
              const normalize=v=>String(v).replace(/^W\//,'').replace(/^"|"$/g,'');
              if(normalize(metadata.etag)!==normalize(etag)) continue;
              etag=metadata.etag;
            }
            await put(path,updated,{
              access:'private',addRandomSuffix:false,allowOverwrite:!!snapshot,
              ...(snapshot ? {ifMatch:etag}:{}),contentType:'application/octet-stream'
            });
          } catch(e) {
            if(conflict(e) || (!snapshot && attempt<4)) continue;
            throw e;
          }
        }
        return response;
      }catch(error){
        console.error('SyncRide snapshot request failed:',error.code||error.name);
        return unavailable(stage+':'+(error.code||error.name));
      }finally{
        if(db)try{db.close()}catch{}
        if(dir)rmSync(dir,{recursive:true,force:true});
      }
    }
    return unavailable();
  }
}
