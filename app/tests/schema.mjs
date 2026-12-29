import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs'
const db=new PGlite()
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key,raw_app_meta_data jsonb not null default '{}'::jsonb); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;`)
await db.exec(fs.readFileSync(new URL('../supabase/migrations/20261229_core.sql',import.meta.url),'utf8'))
await db.exec(fs.readFileSync(new URL('../supabase/migrations/20261229_invites.sql',import.meta.url),'utf8'))
await db.exec(fs.readFileSync(new URL('../supabase/migrations/20261229_enrollment_recovery.sql',import.meta.url),'utf8'))
const a='11111111-1111-1111-1111-111111111111',b='22222222-2222-2222-2222-222222222222',outsider='33333333-3333-3333-3333-333333333333'
const ah='1'.repeat(64),bh='2'.repeat(64)
await db.exec(`insert into public.club_invites(slot,token_hash,display_name_ru,display_name_uk,display_name_en,expires_at) values ('a','${ah}','Member A','Member A','Member A',now()+interval '1 day'),('b','${bh}','Member B','Member B','Member B',now()+interval '1 day');
insert into auth.users(id,raw_app_meta_data) values('${a}','{"antil_invite_hash":"${ah}"}'),('${outsider}','{}');
alter table auth.users disable trigger antil_enroll_on_auth_user_created;
insert into auth.users(id,raw_app_meta_data) values('${b}','{"antil_invite_hash":"${bh}"}');
alter table auth.users enable trigger antil_enroll_on_auth_user_created;
insert into public.catalog_titles(id,data) values('tmdb:movie:123','{"id":"tmdb:movie:123"}');`)
const auth=async(id)=>{await db.exec('reset role');await db.exec(`select set_config('request.jwt.claim.sub','${id}',false);set role authenticated`)}
const assert=(x,label)=>{if(!x)throw Error(label);console.log('PASS',label)}
assert((await db.query("select * from public.members")).rows.length===1,'simulated missing Auth trigger')
await db.exec('set role service_role')
assert((await db.query(`select public.complete_antil_enrollment('${b}') as ok`)).rows[0].ok,'service recovery enrolls invited account')
assert((await db.query(`select public.complete_antil_enrollment('${b}') as ok`)).rows[0].ok,'service recovery idempotent')
assert(!(await db.query(`select public.complete_antil_enrollment('${outsider}') as ok`)).rows[0].ok,'service recovery rejects outsider')
await db.exec('reset role')
assert((await db.query("select * from public.members")).rows.length===2,'invite enrolls exactly two users')
assert((await db.query("select * from public.club_invites where consumed_at is not null")).rows.length===2,'invite tokens consumed')
let replay=false;try{await db.query(`insert into auth.users(id,raw_app_meta_data) values('44444444-4444-4444-4444-444444444444','{"antil_invite_hash":"${ah}"}')`)}catch{replay=true}
assert(replay,'invite replay blocked atomically')
await auth(a)
let inviting=false;try{await db.query("select * from public.club_invites")}catch{inviting=true}
assert(inviting,'members cannot read private invite hashes')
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
let enrollDenied=false;try{await db.query(`select public.complete_antil_enrollment('${outsider}')`)}catch{enrollDenied=true}
assert(enrollDenied,'direct client recovery execution denied')
assert((await db.query("select * from public.entries")).rows.length===0,'uninvited auth user cannot read entries')
let blocked=false;try{await db.query("select public.patch_entry('tmdb:movie:123','{\"status\":\"planned\"}')")}catch{blocked=true}
assert(blocked,'uninvited user cannot write')
await db.exec('reset role; set role anon')
blocked=false;try{await db.query('select * from public.entries')}catch{blocked=true}
assert(blocked,'anonymous reads denied')
await db.close()
