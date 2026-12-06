import {createBlobHandler} from '../lib/blob-handler.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
let data=null, revision=0;
const storage={
 async get(path,options){
   assert.equal(options.access,'private');assert.equal(options.useCache,false);
   return data?{statusCode:200,blob:{etag:'"'+revision+'"',size:data.length},stream:new Response(data).body}:null;
 },
 async head(path){return {etag:String(revision)};},
 async put(path,bytes,options){
   assert.equal(options.access,'private');
   if(data ? options.ifMatch!==String(revision) : options.allowOverwrite) throw Object.assign(new Error('precondition failed'),{name:'BlobPreconditionFailedError'});
   data=Buffer.from(bytes);revision++;
 }
};
const handle=createBlobHandler(storage);
function client(){let cookie='';return async(path,data)=>{const r=await handle(new Request('https://syncride.test/api'+path,{method:data===undefined?'GET':'POST',headers:{Cookie:cookie,...data===undefined?{}:{'Content-Type':'application/json'}},body:data===undefined?undefined:JSON.stringify(data)}));const set=r.headers.get('set-cookie');if(set)cookie=set.split(';')[0];return {status:r.status,...await r.json()}}}
const login=(c,name)=>c('/login',{email:name+'@example.test',password:'DemoRide123'});
test('T1: route/day browse, join poll, live membership and full group',async()=>{const a=client();assert.equal((await login(a,'ayesha')).status,200);const list=await a('/rides?route=Hostel%20to%20Campus');assert.ok(list.rides.length>=2);const r=list.rides[0];assert.equal(r.count,3);const j=await a('/rides/'+r.id+'/join',{});assert.equal(j.ride.count,4);assert.equal(j.ride.status,'confirming');assert.equal((await a('/rides/'+r.id)).ride.members.length,4);assert.equal((await a('/rides/'+r.id+'/join',{})).status,400)});
test('T2: verify group, confirmation, driver, private chat and cancellation',async()=>{const a=client(),s=client();await login(a,'ayesha');await login(s,'sara');let r=(await a('/rides')).mine.find(x=>x.origin==='Campus');let j=await a('/rides/'+r.id+'/confirm',{});assert.equal(j.ride.status,'confirmed');assert.match(j.ride.driver,/demo/);assert.equal((await a('/rides/'+r.id+'/chat',{message:'Meet at the gate'})).status,200);assert.equal((await s('/rides/'+r.id+'/chat')).messages[0].message,'Meet at the gate');const outsider=client();await login(outsider,'ali');assert.equal((await outsider('/rides/'+r.id+'/chat')).status,403);assert.equal((await a('/rides/'+r.id+'/complete',{})).status,200);assert.equal((await s('/rides/'+r.id+'/chat')).status,400)});
test('T3: broadcast, real rider request, unauthorized decision, approve, undo, decline, confirm',async()=>{const a=client(),b=client(),c=client(),h=client();await login(a,'ayesha');await login(b,'ali');await login(c,'sara');await login(h,'hamza');assert.equal((await a('/rides',{kind:'instant',origin:'Hostel',destination:'Campus',minutes:2})).status,400);const r=(await a('/rides',{kind:'instant',origin:'Hostel',destination:'Campus',minutes:10})).ride;assert.deepEqual((await a('/rides/'+r.id)).requests,[]);assert.equal((await h('/rides/'+r.id+'/join',{})).status,403);assert.equal((await b('/rides/'+r.id+'/join',{})).requested,true);assert.equal((await b('/rides/'+r.id+'/decision',{decision:'approve',userId:3})).status,403);assert.equal((await a('/rides/'+r.id+'/decision',{decision:'approve',userId:3})).ride.count,2);assert.equal((await a('/rides/'+r.id+'/decision',{decision:'undo',userId:3})).ride.count,1);assert.equal((await a('/rides/'+r.id+'/decision',{decision:'approve',userId:3})).ride.count,2);await c('/rides/'+r.id+'/join',{});assert.equal((await a('/rides/'+r.id+'/decision',{decision:'decline',userId:2})).status,200);assert.equal((await a('/rides/'+r.id+'/ready',{})).ride.status,'confirming');assert.equal((await a('/rides/'+r.id+'/confirm',{})).ride.status,'confirming');assert.equal((await b('/rides/'+r.id+'/confirm',{})).ride.status,'confirmed')});
test('registration and verification, admin authorization, safety report and past time validation',async()=>{const x=client(),admin=client();const j=await x('/register',{name:'Demo Person',email:'new@example.test',phone:'03000000099',cnic:'0000000000000',gender:'Female',password:'TestDemo123'});assert.equal(j.status,200);assert.ok(j.demoCode);assert.equal((await x('/verify',{code:'000000'})).status,400);assert.equal((await x('/verify',{code:j.demoCode})).user.verified,1);assert.equal((await x('/rides',{kind:'instant',origin:'Hostel',destination:'Campus',minutes:10})).status,403);assert.equal((await x('/admin')).status,403);await login(admin,'admin');assert.equal((await admin('/admin/approve',{id:j.user.id,approved:true})).status,200);assert.equal((await x('/rides',{kind:'poll',origin:'Hostel',destination:'Campus',start:Date.now()-1000,end:Date.now()+30000})).status,400);assert.equal((await x('/reports',{category:'',description:''})).status,400);assert.match((await x('/reports',{category:'Other',description:'Demo report'})).reference,/SR-/);assert.equal((await admin('/admin')).reports[0].description,'Demo report')});

test('Concurrent requests retry on stale ETags without losing committed rides',async()=>{
 const a=client(),b=client();await Promise.all([login(a,'ayesha'),login(b,'ali')]);
 const start=Date.now()+3600000;
 const [r1,r2]=await Promise.all([
   a('/rides',{kind:'poll',origin:'Concurrency A',destination:'Campus',start,end:start+600000}),
   b('/rides',{kind:'poll',origin:'Concurrency B',destination:'Campus',start,end:start+600000})
 ]);
 assert.equal(r1.status,200);assert.equal(r2.status,200);
 assert.notEqual(r1.ride.id,r2.ride.id);
 assert.ok((await a('/rides')).rides.some(r=>r.id===r2.ride.id));
});
test('City discovery, case-insensitive search, cross-city isolation and matching',async()=>{
 const a=client(),b=client();await login(a,'ayesha');await login(b,'ali');
 const lahore=await a('/rides?city=Lahore');assert.ok(lahore.rides.some(r=>r.origin==='Gulberg'));assert.ok(lahore.rides.every(r=>r.city==='Lahore'));
 const karachi=await a('/rides?city=Karachi&route=Clifton');assert.ok(karachi.rides.length);assert.ok(karachi.rides.every(r=>r.city==='Karachi'&&r.destination==='Clifton'));
 assert.equal((await a('/rides?city=Lahore&route=Clifton')).rides.length,0);
 const start=Date.now()+3600000,end=start+1800000;
 const first=await a('/rides',{kind:'poll',city:'Gujranwala',origin:'Model Town',destination:'Railway Station',start,end,capacity:3});
 assert.equal(first.ride.city,'Gujranwala');assert.equal(first.ride.capacity,3);
 const other=await b('/rides',{kind:'poll',city:'Lahore',origin:'Model Town',destination:'Railway Station',start,end});
 assert.notEqual(first.ride.id,other.ride.id);assert.equal(other.matched,undefined);
 const same=await b('/rides',{kind:'poll',city:' gujranwala ',origin:'MODEL TOWN',destination:'Railway Station',start,end});
 assert.equal(same.matched,true);assert.equal(first.ride.id,same.ride.id);assert.equal(same.ride.count,2);
 assert.ok((await b('/rides?city=Gujranwala')).rides.every(r=>r.city.toLowerCase()==='gujranwala'));
});
test('Custom-city instant ride creation, duplicate requests, approval, cancellation, preferences and logout',async()=>{
 const a=client(),b=client();await login(a,'ayesha');await login(b,'ali');
 const made=await a('/rides',{kind:'instant',city:'Bahawalpur',origin:'Farid Gate',destination:'Model Town',minutes:15,capacity:2});
 assert.equal(made.status,200);const id=made.ride.id;
 assert.ok((await b('/rides?city=Bahawalpur')).rides.some(r=>r.id===id));
 assert.ok(!(await b('/rides?city=Lahore')).rides.some(r=>r.id===id));
 await b('/rides/'+id+'/join',{});await b('/rides/'+id+'/join',{});
 assert.equal((await a('/rides/'+id)).requests.length,1);
 assert.equal((await a('/rides/'+id+'/decision',{decision:'approve',userId:3})).ride.status,'confirming');
 assert.equal((await a('/rides/'+id+'/confirm',{})).status,200);
 assert.equal((await b('/rides/'+id+'/confirm',{})).ride.status,'confirmed');
 assert.equal((await a('/rides/'+id+'/leave',{everyone:true})).status,200);
 assert.ok(!(await b('/rides')).mine.some(r=>r.id===id));
 const profile=(await a('/me')).user;
 assert.equal((await a('/profile',{name:profile.name,phone:profile.phone,same_gender:true,notifications:false})).user.same_gender,1);
 const sameGender=await a('/rides',{kind:'instant',city:'Bahawalpur',origin:'Farid Gate',destination:'Satellite Town',minutes:10,same_gender:true});
 assert.equal((await b('/rides/'+sameGender.ride.id+'/join',{})).status,400);
 assert.equal((await a('/logout',{})).status,200);assert.equal((await a('/me')).user,null);
});
