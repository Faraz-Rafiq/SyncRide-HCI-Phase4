import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRequest} from '../lib/router.js';
test('Vercel single-segment dispatch preserves POST method, cookies, and body for nested workflows',async()=>{
 const r=new Request('https://example.test/api/router?endpoint=%2Frides%2F15%2Fdecision',{method:'POST',headers:{'Content-Type':'application/json',Cookie:'sr=abc'},body:JSON.stringify({decision:'approve',userId:3})});
 const n=normalizeRequest(r);assert.equal(new URL(n.url).pathname,'/api/rides/15/decision');assert.equal(n.method,'POST');assert.equal(n.headers.get('cookie'),'sr=abc');assert.deepEqual(await n.json(),{decision:'approve',userId:3});
 assert.equal(normalizeRequest(new Request('https://example.test/api/router?endpoint=%2F%2Fevil.test')),null);
});
