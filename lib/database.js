// The application uses a D1-style interface; this adapter targets a remote libSQL transaction.
export function database(executor) {
  function prepare(sql) {
    let args=[];
    return {
      bind(...values){args=values;return this;},
      async run(){const r=await executor.execute({sql,args});return {meta:{last_row_id:Number(r.lastInsertRowid??0),changes:r.rowsAffected}};},
      async all(){const r=await executor.execute({sql,args});return {results:r.rows.map(x=>({...x}))};},
      async first(){const r=await executor.execute({sql,args});return r.rows.length?{...r.rows[0]}:null;}
    };
  }
  return {prepare,async batch(statements){const out=[];for(const statement of statements)out.push(await statement.run());return out;}};
}
