
const now=()=>Date.now(), minute=60000;
const bytes=n=>crypto.getRandomValues(new Uint8Array(n));
const hex=a=>Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');
const fromHex=s=>Uint8Array.from(s.match(/.{2}/g).map(x=>parseInt(x,16)));
const randomBytes=n=>({toString:()=>hex(bytes(n))});
const randomInt=(lo,hi)=>lo+crypto.getRandomValues(new Uint32Array(1))[0]%(hi-lo);
const enc=new TextEncoder();
const hash=async v=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(v))));
async function derive(s,salt){const k=await crypto.subtle.importKey('raw',enc.encode(s),'PBKDF2',false,['deriveBits']);return hex(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:fromHex(salt),iterations:100000},k,256)))}
async function pw(s){const salt=hex(bytes(16));return salt+':'+await derive(s,salt)}
async function check(s,v){const [salt,key]=v.split(':');const a=await derive(s,salt);let diff=a.length^key.length;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^key.charCodeAt(i);return diff===0}
function service(db){
 const run=async(q,...p)=>{const x=await db.prepare(q).bind(...p).run();return {lastInsertRowid:x.meta.last_row_id,changes:x.meta.changes}};
 const get=async(q,...p)=>await db.prepare(q).bind(...p).first();
 const all=async(q,...p)=>(await db.prepare(q).bind(...p).all()).results;
async function user(id){return (await get('SELECT id,name,email,phone,gender,verified,approved,role,same_gender,notifications,city FROM users WHERE id=?',id))}
async function rider(id){return (await get('SELECT id,name,gender,approved,verified FROM users WHERE id=?',id))}
async function notify(id,message){if((await user(id))?.notifications)(await run('INSERT INTO notices(user_id,message,created) VALUES(?,?,?)',id,message,now()))}
async function members(id){return (await all('SELECT u.id,u.name,u.gender,u.verified,u.approved,m.confirmed FROM members m JOIN users u ON m.user_id=u.id WHERE m.ride_id=? ORDER BY m.user_id',id))}
async function ride(id){return (await get('SELECT * FROM rides WHERE id=?',id))}
async function summary(r){return {...r,members:(await members(r.id)),count:(await members(r.id)).length}}
async function seed(){
 const userColumns=await all('PRAGMA table_info(users)');
 if(!userColumns.some(x=>x.name==='city'))await run("ALTER TABLE users ADD COLUMN city TEXT NOT NULL DEFAULT 'Faisalabad'");
 const columns=await all('PRAGMA table_info(rides)');
 if(!columns.some(x=>x.name==='city'))await run("ALTER TABLE rides ADD COLUMN city TEXT NOT NULL DEFAULT 'Faisalabad'");
 if(!columns.some(x=>x.name==='demo_key'))await run('ALTER TABLE rides ADD COLUMN demo_key TEXT');
 if(!(await get('SELECT count(*) n FROM users')).n){
 const list=[['Ayesha Khan','ayesha@example.test','Female'],['Sara Khan','sara@example.test','Female'],['Ali Raza','ali@example.test','Male'],['Sana Malik','sana@example.test','Female'],['Hamza Ali','hamza@example.test','Male'],['Demo Admin','admin@example.test','Other']];
 const password=await pw('DemoRide123'),t=now()+24*60*minute;
 const statements=list.map(([name,email,gender],i)=>db.prepare('INSERT OR IGNORE INTO users(id,name,email,phone,gender,password,verified,approved,role) VALUES(?,?,?,?,?,?,?,?,?)').bind(i+1,name,email,'0300000000'+i,gender,password,1,i===4?0:1,i===5?'admin':'rider'));
 for(const [i,owner,o,d,start,cap,status,ids] of [[1,2,'Hostel','Campus',t,4,'open',[2,3,4]],[2,3,'Hostel','Campus',t+4*minute,4,'open',[3,4]],[3,1,'Campus','Hostel',t+2*minute,3,'confirming',[1,2,4]]]){
 statements.push(db.prepare("INSERT OR IGNORE INTO rides(id,owner,kind,origin,destination,start,end,capacity,status,deadline) VALUES(?,?,'poll',?,?,?,?,?,?,?)").bind(i,owner,o,d,start,start+30*minute,cap,status,status==='confirming'?now()+10*minute:null));
 for(const x of ids)statements.push(db.prepare('INSERT OR IGNORE INTO members VALUES(?,?,?)').bind(i,x,status==='confirming'&&x!==1?1:0));
 }
 await db.batch(statements);
 }
 // Public classroom fixtures: non-destructive, once per day, with real city names.
 // Existing user-created rides, accounts and memberships are never overwritten.
 const demo=await get("SELECT id FROM users WHERE email='sara@example.test' AND id=2");
 if(!demo)return;
 const stamp=new Date(now()+5*60*minute).toISOString().slice(0,10);
 const examples=[
  ['Faisalabad','D Ground','Railway Station'],['Faisalabad','Clock Tower','Kohinoor City'],
  ['Lahore','Gulberg','Johar Town'],['Lahore','Liberty Market','Mall Road'],
  ['Karachi','Gulshan-e-Iqbal','Clifton'],['Karachi','Saddar','North Nazimabad'],
  ['Islamabad','F-10 Markaz','Blue Area'],['Rawalpindi','Saddar','Commercial Market'],
  ['Multan','Gulgasht','Cantt'],['Peshawar','University Town','Saddar'],
  ['Quetta','Jinnah Road','Satellite Town'],['Sialkot','Cantt','Paris Road']
 ];
 if(await get('SELECT id FROM rides WHERE demo_key=?','city:'+stamp+':0'))return;
 for(let i=0;i<examples.length;i++){
  const [city,origin,destination]=examples[i],start=now()+(20+i%2*3)*60*minute;
  const id=Number((await run("INSERT INTO rides(owner,kind,origin,destination,start,end,capacity,city,demo_key) VALUES(2,'poll',?,?,?,?,4,?,?)",origin,destination,start,start+30*minute,city,'city:'+stamp+':'+i)).lastInsertRowid);
  for(const uid of [2,3,4])await run('INSERT INTO members VALUES(?,?,0)',id,uid);
 }
}
async function updateRide(id){
 let r=(await ride(id));if(!r)return;
 let m=(await members(id));
 if(r.status==='open'&&(m.length>=r.capacity || (r.start<=now()&&m.length>=2))){
  (await run("UPDATE rides SET status='confirming',deadline=? WHERE id=?",now()+10*minute,id));
  for(const u of m) (await notify(u.id,'Group ready! Tap to confirm'));
 }else if(r.status==='open'&&r.start<=now()){(await run("UPDATE rides SET status='cancelled' WHERE id=?",id))}
 r=(await ride(id));
 if(r.status==='confirming'&&r.deadline<now()){
  (await run("UPDATE rides SET status='cancelled' WHERE id=?",id));for(const u of m) (await notify(u.id,'Confirmation window expired. Please find another ride.'));
 }else if(r.status==='confirming'&&m.length>=2&&m.every(u=>u.confirmed&&u.verified&&u.approved)){
  const candidates=[{provider:'Demo partner A',driver:'Imran (demo)',vehicle:'White Suzuki Alto · DEMO-1234',fare:1800},{provider:'Demo partner B',driver:'Hassan (demo)',vehicle:'Silver Wagon R · DEMO-5678',fare:2000}];
  const d=candidates.sort((a,b)=>a.fare-b.fare)[0];
  (await run("UPDATE rides SET status='confirmed',driver=?,vehicle=?,fare=?,provider=? WHERE id=?",d.driver,d.vehicle,d.fare,d.provider,id));
  for(const u of m) (await notify(u.id,'Ride confirmed. Your demo driver details are ready.'));
 }
}
async function refresh(){(await run('DELETE FROM sessions WHERE expires<=?',now()));(await run("UPDATE rides SET status='completed' WHERE status='confirmed' AND end<=?",now()));for(const r of (await all("SELECT id FROM rides WHERE status IN ('open','confirming')")))(await updateRide(r.id));(await run("DELETE FROM messages WHERE ride_id IN (SELECT id FROM rides WHERE status IN ('cancelled','completed') OR end<?)",now()));}

function fail(message,status=400){throw Object.assign(new Error(message),{status})}
function requireApproval(u){if(!u.approved||!u.verified)fail('Your account needs admin approval before you can join rides.',403)}
function need(x,msg){if(!x)fail(msg)}
function text(v,max=120){return typeof v==='string'?v.trim().slice(0,max):''}
const normalize=v=>String(v||'').trim().replace(/\s+/g,' ').toLowerCase();
const sameRoute=(a,b)=>normalize(a.city)===normalize(b.city)&&normalize(a.origin)===normalize(b.origin)&&normalize(a.destination)===normalize(b.destination);
async function compatible(r,u){
 const ms=(await members(r.id));
 if((r.same_gender||u.same_gender)&&ms.some(x=>x.gender!==u.gender))return false; for(const x of ms)if((await user(x.id)).same_gender&&x.gender!==u.gender)return false;return true;
}
function routeInput(b,kind){
 const origin=text(b.origin),destination=text(b.destination),city=text(b.city||'Faisalabad',60);
 need(city,'Enter a city.');
 need(origin&&destination,'Enter pickup and drop-off points.');need(origin.toLowerCase()!==destination.toLowerCase(),'Pickup and drop-off must be different.');
 const start=kind==='instant'?now()+Number(b.minutes)*minute:Number(b.start),end=kind==='instant'?start+30*minute:Number(b.end);
 if(kind==='instant')need(Number.isFinite(Number(b.minutes))&&Number(b.minutes)>=5&&Number(b.minutes)<=60,'Leaving time must be at least 5 minutes from now and no more than 60.');
 need(Number.isFinite(start)&&Number.isFinite(end)&&start>now(),'Pick a time in the future. This one has already passed.');need(end>start,'End time must be after start time.');
 return {origin,destination,start,end,city};
}
async function session(u,res){const token=randomBytes(32).toString('hex');(await run('INSERT INTO sessions VALUES(?,?,?)',(await hash(token)),u.id,now()+60*minute));res.set('Set-Cookie',`sr=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600; Secure`)}
async function auth(req){const token=req.headers.get('cookie')?.match(/(?:^|;\s*)sr=([a-f0-9]+)/)?.[1];if(!token)return null;const s=(await get('SELECT * FROM sessions WHERE token=? AND expires>?',(await hash(token)),now()));if(!s)return null;(await run('UPDATE sessions SET expires=? WHERE token=?',now()+60*minute,(await hash(token))));return (await user(s.user_id))}
async function accessRide(id,u){requireApproval(u);const r=(await ride(id));if(!r)fail('Ride not found.',404);return r}
async function joined(r,u){if(!(await members(r.id)).some(m=>m.id===u.id))fail('You are not in this ride.',403)}
function requestOwner(r,u){if(r.owner!==u.id)fail('Only the ride creator can manage requests.',403)}
async function body(req){const a=await req.text();if(a.length>3e6)fail('Attachment is too large.',413);try{const v=a?JSON.parse(a):{};if(!v||typeof v!=='object'||Array.isArray(v))throw Error();return v}catch{fail('Please enter valid data.')}}
async function api(req,res,url){
 const p=url.pathname, method=req.method,b=method==='POST'?await body(req):{},u=(await auth(req));(await refresh());
 if(method==='GET'&&p==='/api/me')return {user:u};
 if(method==='POST'&&p==='/api/login'){
  const account=(await get('SELECT * FROM users WHERE email=?',text(b.email).toLowerCase()));
  if(!account||typeof b.password!=='string'||b.password.length>200||!(await check(b.password,account.password)))fail('Wrong email or password.',401);
  (await session(account,res));return {user:(await user(account.id))};
 }
 if(method==='POST'&&p==='/api/register'){
  const name=text(b.name),email=text(b.email).toLowerCase(),phone=text(b.phone),gender=text(b.gender),cnic=text(b.cnic).replace(/-/g,'');
  need(name,'Enter a fictional name.');need(/^[a-z0-9._+-]+@example\.test$/.test(email),'Use a fictional email ending @example.test.');need(/^0300000\d{4}$/.test(phone),'Use a fictional mobile number such as 03000000099 (11 digits).');need(cnic==='0000000000000','Use the fictional CNIC 0000000000000.');need(['Female','Male','Other'].includes(gender),'Choose your gender or prefer not to say.');
  need(typeof b.password==='string'&&b.password.length>=8&&b.password.length<=128&&/[A-Z]/.test(b.password)&&/[a-z]/.test(b.password)&&/\d/.test(b.password),'Use upper- and lower-case letters and a number, at least 8 characters.');
  if((await get('SELECT id FROM users WHERE email=?',email)))fail('An account already uses this email.',409);
  const code=String(randomInt(100000,1000000)),id=Number((await run('INSERT INTO users(name,email,phone,gender,cnic,password,code,code_time) VALUES(?,?,?,?,?,?,?,?)',name,email,phone,gender,'DEMO-CNIC-NOT-STORED',(await pw(b.password)),(await hash(code)),now())).lastInsertRowid);
  (await session((await user(id)),res));return {user:(await user(id)),demoCode:code};
 }
 if(!u)fail('You were signed out. Log in to continue.',401);
 if(method==='POST'&&p==='/api/logout'){const token=req.headers.get('cookie')?.match(/(?:^|;\s*)sr=([a-f0-9]+)/)?.[1];if(token)(await run('DELETE FROM sessions WHERE token=?',(await hash(token))));res.set('Set-Cookie','sr=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return {ok:true}}
 if(method==='POST'&&p==='/api/verify'){
  const a=(await get('SELECT * FROM users WHERE id=?',u.id));if(a.verified)return {user:u};
  if(a.attempts>=3||now()-a.code_time>24*60*minute)fail('Request a new verification code.');
  if((await hash(text(b.code)))!==a.code){(await run('UPDATE users SET attempts=attempts+1 WHERE id=?',u.id));fail('That code is wrong. '+(2-a.attempts)+' attempts left.')}
  (await run('UPDATE users SET verified=1,code=NULL WHERE id=?',u.id));return {user:(await user(u.id))};
 }
 if(method==='POST'&&p==='/api/resend'){if(u.verified)fail('Account already verified.');const a=(await get('SELECT code_time FROM users WHERE id=?',u.id));if(a.code_time&&now()-a.code_time<minute)fail('Please wait 60 seconds before requesting a new code.');const code=String(randomInt(100000,1000000));(await run('UPDATE users SET code=?,code_time=?,attempts=0 WHERE id=?',(await hash(code)),now(),u.id));return {demoCode:code}}
 if(p==='/api/profile'&&method==='POST'){
  const name=text(b.name),phone=text(b.phone);need(name,'Enter your full name.');need(/^03\d{9}$/.test(phone),'Enter an 11-digit mobile number, e.g. 03001234567.');
  if(phone!==u.phone)fail('Mobile number changes require fresh verification. Use your current number in this demo.');
  (await run('UPDATE users SET name=?,same_gender=?,notifications=? WHERE id=?',name,b.same_gender?1:0,b.notifications?1:0,u.id));return {user:(await user(u.id))};
 }
 if(p==='/api/admin'&&method==='GET'){if(u.role!=='admin')fail('Admin access required.',403);return {users:(await all("SELECT id,name,email,verified,approved FROM users WHERE role='rider'")),reports:(await all('SELECT id,category,description,created FROM reports ORDER BY id DESC'))}}
 if(p==='/api/admin/approve'&&method==='POST'){if(u.role!=='admin')fail('Admin access required.',403);const a=(await user(Number(b.id)));need(a&&a.verified&&a.role==='rider','Account must verify first.');(await run('UPDATE users SET approved=? WHERE id=?',b.approved?1:0,a.id));return {ok:true}}
 if(p==='/api/notices'&&method==='GET')return {notices:(await all('SELECT id,message,created FROM notices WHERE user_id=? ORDER BY id DESC LIMIT 20',u.id))};
 if(p==='/api/rides'&&method==='GET'){requireApproval(u);
  const route=normalize(text(url.searchParams.get('route'))).replace(/\s*→\s*/g,' to '), city=normalize(text(url.searchParams.get('city'),60));
  if(city&&normalize(u.city)!==city)await run('UPDATE users SET city=? WHERE id=?',text(url.searchParams.get('city'),60),u.id);
  const rides=[],mine=[];for(const r of (await all("SELECT * FROM rides WHERE status='open' AND start>? ORDER BY start",now())))if((!city||normalize(r.city)===city)&&(!route||normalize(r.origin+' to '+r.destination).includes(route))&&(await compatible(r,u)))rides.push((await summary(r))); for(const r of (await all("SELECT DISTINCT r.* FROM rides r LEFT JOIN members m ON r.id=m.ride_id WHERE (r.owner=? OR m.user_id=?) AND r.status NOT IN ('cancelled','completed') ORDER BY r.start",u.id,u.id)))mine.push((await summary(r)));return {rides,mine};
 }
 if(method==='POST'&&p==='/api/rides'){
  requireApproval(u);const kind=b.kind==='instant'?'instant':'poll',v=routeInput(b,kind);
  if(normalize(u.city)!==normalize(v.city))await run('UPDATE users SET city=? WHERE id=?',v.city,u.id);
  const cap=Number(b.capacity||4);need(Number.isInteger(cap)&&cap>=2&&cap<=4,'Choose 2 to 4 seats.');
  if(kind==='poll'){
   let match;for(const r of (await all("SELECT * FROM rides WHERE kind='poll' AND status='open' AND start<=? AND end>=?",v.end,v.start))){if(sameRoute(r,v)&&(!b.same_gender||r.same_gender)&&(await compatible(r,u))&&(await members(r.id)).length<r.capacity){match=r;break}}
   if(match&&!(await members(match.id)).some(m=>m.id===u.id)){(await run('INSERT INTO members VALUES(?,?,0)',match.id,u.id));(await updateRide(match.id));return {ride:(await summary((await ride(match.id)))),matched:true}}
   if(match) return {ride:(await summary(match)),matched:true};
  }
  const id=Number((await run('INSERT INTO rides(owner,kind,origin,destination,start,end,capacity,same_gender,city) VALUES(?,?,?,?,?,?,?,?,?)',u.id,kind,v.origin,v.destination,v.start,v.end,cap,b.same_gender?1:0,v.city)).lastInsertRowid);
  (await run('INSERT INTO members VALUES(?,?,0)',id,u.id));
  if(kind==='instant'){for(const x of (await all("SELECT id FROM users WHERE id<>? AND approved=1 AND verified=1 AND role='rider'",u.id)))if(normalize((await user(x.id)).city)===normalize(v.city)&&(await compatible((await ride(id)),(await user(x.id)))))(await notify(x.id,'Instant ride available in '+v.city+': '+v.origin+' to '+v.destination));}
  return {ride:(await summary((await ride(id))))};
 }
 const match=p.match(/^\/api\/rides\/(\d+)(?:\/([a-z-]+))?$/);
 if(match){
  const r=(await accessRide(Number(match[1]),u)),action=match[2],id=r.id;
  if(method==='GET'&&!action){if(r.status!=='open')(await joined(r,u));return {ride:(await summary(r)),requests:r.owner===u.id?(await all('SELECT q.status,q.updated,u.id,u.name,u.approved,u.verified FROM requests q JOIN users u ON q.user_id=u.id WHERE ride_id=?',id)):[]}}
  if(method==='POST'&&action==='join'){
   requireApproval(u);need(r.status==='open','This ride is no longer open.');need((await compatible(r,u)),'This ride does not match your gender preference.');need((await members(id)).length<r.capacity,'This poll is full.');
   if(r.kind==='instant'){if(r.owner===u.id)fail('You created this ride.');if((await members(id)).some(x=>x.id===u.id))fail('You already joined this ride.');const prior=await get('SELECT status FROM requests WHERE ride_id=? AND user_id=?',id,u.id);if(prior?.status==='pending')return {requested:true};(await run("INSERT INTO requests VALUES(?,?,'pending',?) ON CONFLICT(ride_id,user_id) DO UPDATE SET status=CASE WHEN status='approved' THEN status ELSE 'pending' END,updated=excluded.updated",id,u.id,now()));(await notify(r.owner,u.name+' requested to join'));return {requested:true}}
   (await run('INSERT OR IGNORE INTO members VALUES(?,?,0)',id,u.id));(await updateRide(id));return {ride:(await summary((await ride(id))))};
  }
  if(method==='POST'&&action==='decision'){
   requireApproval(u);requestOwner(r,u);need(r.kind==='instant'&&['open','confirming'].includes(r.status),'This ride is locked.');const uid=Number(b.userId),q=(await get('SELECT * FROM requests WHERE ride_id=? AND user_id=?',id,uid));need(q,'Request not found.');
   if(b.decision==='approve'){
    need(r.status==='open'&&q.status==='pending','This request cannot be approved.');const target=(await user(uid));requireApproval(target);need((await compatible(r,target)),'Gender preference does not match.');need((await members(id)).length<r.capacity,'This ride is full.');(await run('INSERT OR IGNORE INTO members VALUES(?,?,0)',id,uid));(await run("UPDATE requests SET status='approved',updated=? WHERE ride_id=? AND user_id=?",now(),id,uid));(await notify(uid,'Your request was approved.'));
   }else if(b.decision==='undo'){
    need(q.status==='approved'&&now()-q.updated<=5*minute,'The undo period has ended.');need(r.status!=='confirmed','Ride is already locked.');(await run('DELETE FROM members WHERE ride_id=? AND user_id=?',id,uid));(await run("UPDATE requests SET status='pending',updated=? WHERE ride_id=? AND user_id=?",now(),id,uid));(await run("UPDATE rides SET status='open',deadline=NULL WHERE id=?",id));(await run('UPDATE members SET confirmed=0 WHERE ride_id=?',id));(await notify(uid,'The approval was reversed.'));
   }else if(b.decision==='decline'){need(q.status==='pending','Request already handled.');(await run("UPDATE requests SET status='declined',updated=? WHERE ride_id=? AND user_id=?",now(),id,uid));(await notify(uid,'Your ride request was declined.'))}
   else fail('Unknown decision.');(await updateRide(id));return {ride:(await summary((await ride(id))))};
  }
  if(method==='POST'&&action==='ready'){requireApproval(u);requestOwner(r,u);need(r.kind==='instant'&&r.status==='open'&&(await members(id)).length>=2,'At least two riders must join.');(await run("UPDATE rides SET status='confirming',deadline=? WHERE id=?",now()+10*minute,id));for(const x of (await members(id)))(await notify(x.id,'Group ready! Tap to confirm'));return {ride:(await summary((await ride(id))))}}
  if(method==='POST'&&action==='confirm'){requireApproval(u);(await joined(r,u));need(r.status==='confirming'&&r.deadline>now(),'Confirmation is no longer available.');(await run('UPDATE members SET confirmed=1 WHERE ride_id=? AND user_id=?',id,u.id));(await updateRide(id));return {ride:(await summary((await ride(id))))}}
  if(method==='POST'&&action==='leave'){(await joined(r,u));need(['open','confirming','confirmed'].includes(r.status),'This ride has ended.');if(b.everyone){requestOwner(r,u);(await run("UPDATE rides SET status='cancelled' WHERE id=?",id));(await run('DELETE FROM messages WHERE ride_id=?',id))}
   else{(await run('DELETE FROM members WHERE ride_id=? AND user_id=?',id,u.id));(await run('DELETE FROM requests WHERE ride_id=? AND user_id=?',id,u.id));const m=(await members(id));if(!m.length||(r.status==='confirmed'&&m.length<2)){(await run("UPDATE rides SET status='cancelled' WHERE id=?",id));(await run('DELETE FROM messages WHERE ride_id=?',id))}else if(r.status==='confirmed'){if(r.owner===u.id)(await run('UPDATE rides SET owner=? WHERE id=?',m[0].id,id))}else{if(r.owner===u.id)(await run('UPDATE rides SET owner=? WHERE id=?',m[0].id,id));(await run("UPDATE rides SET status='open',deadline=NULL WHERE id=?",id));(await run('UPDATE members SET confirmed=0 WHERE ride_id=?',id))}}
   for(const x of (await members(id)))(await notify(x.id,'A rider left or cancelled the ride.'));return {ok:true}}
  if(method==='POST'&&action==='complete'){(await joined(r,u));requestOwner(r,u);need(r.status==='confirmed','Ride is not confirmed.');(await run("UPDATE rides SET status='completed' WHERE id=?",id));(await run('DELETE FROM messages WHERE ride_id=?',id));return {ok:true}}
  if(action==='chat'){(await joined(r,u));need(r.status==='confirmed'&&r.end>now(),'Contact group is closed.');if(method==='GET')return {messages:(await all('SELECT m.id,m.message,m.created,u.name,u.id user_id FROM messages m JOIN users u ON m.user_id=u.id WHERE ride_id=? ORDER BY m.id',id))};const message=text(b.message,500);need(message,'Write a message.');(await run('INSERT INTO messages(ride_id,user_id,message,created) VALUES(?,?,?,?)',id,u.id,message,now()));return {ok:true}}
 }
 if(p==='/api/reports'&&method==='POST'){
  const category=text(b.category),description=text(b.description,2000);need(['Harassment','Unsafe driving','Route deviation','Other'].includes(category),'Choose what happened.');need(description,'Add a short description of the problem.');
  const image=null;if(b.attachment)fail('For this public classroom demo, please submit a fictional text-only report.');if(image)need(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image)&&image.length<2.8e6,'Choose a PNG, JPEG or WebP under 2 MB.');
  const id=Number((await run('INSERT INTO reports(user_id,category,description,attachment,created) VALUES(?,?,?,?,?)',u.id,category,description,image,now())).lastInsertRowid);return {reference:'SR-'+String(id+20416)};
 }
 fail('Page not found.',404);
}

return {api,seed}
}
const assets={};
export default {async fetch(req,env){
 const url=new URL(req.url);
 const headers=new Headers({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store'});
 try{
  if(!url.pathname.startsWith('/api/')){const key=url.pathname==='/'?'/index.html':url.pathname;const a=assets[key];if(!a)return new Response('Not found',{status:404});headers.set('content-type',a[0]);return new Response(a[1],{headers});}
  headers.set('content-type','application/json');if(req.method==='POST'&&req.headers.get('origin')&&req.headers.get('origin')!==url.origin)return new Response(JSON.stringify({error:'Unexpected request origin.'}),{status:403,headers});
  const svc=service(env.DB);await svc.seed();const value=await svc.api(req,headers,url);return new Response(JSON.stringify(value),{headers});
 }catch(e){console.error(e.message);headers.set('content-type','application/json');return new Response(JSON.stringify({error:e.status?e.message:'Something went wrong. Try again.'}),{status:e.status||500,headers})}
}};
