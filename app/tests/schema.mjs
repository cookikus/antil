import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs'
const db=new PGlite()
await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;`)
await db.exec(fs.readFileSync(new URL('../supabase/migrations/20261229_core.sql',import.meta.url),'utf8'))
const a='11111111-1111-1111-1111-111111111111',b='22222222-2222-2222-2222-222222222222',outsider='33333333-3333-3333-3333-333333333333'
await db.exec(`insert into auth.users values('${a}'),('${b}'),('${outsider}'); insert into public.members(user_id,slot) values('${a}','a'),('${b}','b'); insert into public.catalog_titles(id,data) values('tmdb:movie:123','{"id":"tmdb:movie:123"}');`)
const auth=async(id)=>{await db.exec('reset role');await db.exec(`select set_config('request.jwt.claim.sub','${id}',false);set role authenticated`)}
const assert=(x,label)=>{if(!x)throw Error(label);console.log('PASS',label)}
await auth(a)
await db.query("select public.patch_entry('tmdb:movie:123','{\"rating\":9.7,\"status\":\"watched\"}')")
await db.query("select public.patch_entry('tmdb:movie:123','{\"review\":\"Good\"}')")
let r=await db.query("select data from public.entries where owner='a'")
assert(r.rows[0].data.rating===9.7&&r.rows[0].data.review==='Good','atomic patch preserves rating and review')
await db.exec("insert into public.shared_items values('tmdb:movie:123')")
await auth(b)
r=await db.query("select data from public.entries where owner='a'")
assert(r.rows.length===1,'friend can see rating')
r=await db.query("update public.entries set data='{\"status\":\"planned\"}' where owner='a' returning owner")
assert(r.rows.length===0,'friend cannot edit other owner')
assert((await db.query("select * from public.shared_items")).rows.length===1,'friend sees shared list')
await auth(outsider)
assert((await db.query("select * from public.entries")).rows.length===0,'uninvited auth user cannot read entries')
let blocked=false;try{await db.query("select public.patch_entry('tmdb:movie:123','{\"status\":\"planned\"}')")}catch{blocked=true}
assert(blocked,'uninvited user cannot write')
await db.exec('reset role; set role anon')
blocked=false;try{await db.query('select * from public.entries')}catch{blocked=true}
assert(blocked,'anonymous reads denied')
await db.close()
