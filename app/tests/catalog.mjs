import assert from 'node:assert/strict'
import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const source=fs.readFileSync(new URL('../supabase/functions/catalog/index.ts',import.meta.url),'utf8')
const transpiled=stripTypeScriptTypes(source.replace("import {createClient} from 'npm:@supabase/supabase-js@2'","const createClient=globalThis.__catalogMockClient"),{mode:'transform'})
let handler, member=true, loggedIn=true, calls=[]
globalThis.Deno={env:{get:()=> 'test'},serve:fn=>{handler=fn}}
globalThis.__catalogMockClient=()=>({auth:{getUser:async()=>({data:{user:loggedIn?{id:'test'}:null},error:null})},from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:member?{slot:'a'}:null})})})})})
const title=(id,genre_ids,original_language='en')=>({id,genre_ids,original_language,title:'Title '+id,name:'Title '+id,release_date:'1999-01-01',first_air_date:'1999-01-01',vote_average:8.2,vote_count:100,popularity:10})
globalThis.fetch=async url=>{
 const u=new URL(url);calls.push({path:u.pathname,params:Object.fromEntries(u.searchParams)})
 const page=Number(u.searchParams.get('page')??1), tv=u.pathname.endsWith('/tv')
 const results=tv?[title(20+page,[18]),title(30+page,[16],'ja'),title(40+page,[16],'en')]:[title(page,[28,18]),title(10+page,[16],'ja'),title(50+page,[16],'en'),{...title(70+page,[18]),adult:true}]
 return new Response(JSON.stringify({results,total_pages:tv?2:3}),{status:200,headers:{'Content-Type':'application/json'}})
}
await import('data:text/javascript;base64,'+Buffer.from(transpiled).toString('base64'))
const run=async(b)=>{calls=[];const r=await handler(new Request('https://example.invalid',{method:'POST',headers:{Authorization:'Bearer test','Content-Type':'application/json'},body:JSON.stringify({action:'browse',lang:'ru',...b})}));return {status:r.status,body:await r.json(),calls:[...calls]}}
let x=await run({kind:'movie'})
assert.equal(x.status,200)
assert.equal(x.calls.length,1);assert.equal(x.calls[0].path,'/3/discover/movie');assert.equal(x.calls[0].params.without_genres,'16')
assert.deepEqual(x.body.items.map(i=>i.id),['tmdb:movie:1']);assert.deepEqual(x.body.next,{movie:2,tv:null})
x=await run({kind:'movie',cursor:x.body.next})
assert.equal(x.calls[0].params.page,'2');assert.equal(x.body.items[0].id,'tmdb:movie:2')
console.log('PASS separate movie catalog and page progression')
x=await run({kind:'series',query:'Classic',year:'1999',genre:'drama'})
assert.equal(x.calls[0].path,'/3/search/tv');assert.equal(x.calls[0].params.first_air_date_year,'1999');assert.equal(x.calls[0].params.query,'Classic');assert.equal(x.body.items.length,1)
console.log('PASS independent TV search, year, genre')
x=await run({kind:'anime'})
assert.equal(x.calls.length,2);assert.ok(x.calls.every(c=>c.params.with_original_language==='ja'&&c.params.with_genres==='16'));assert.ok(x.body.items.every(i=>i.kind==='anime'))
x=await run({kind:'animation'})
assert.equal(x.calls.length,2);assert.ok(x.body.items.every(i=>i.kind==='animation'))
console.log('PASS anime and non-Japanese animation categories')
x=await run({kind:'all',sort:'top',genre:'drama',year:'1999'})
assert.ok(x.calls.every(c=>c.params.sort_by==='vote_average.desc'&&c.params['vote_count.gte']==='100'&&c.params.with_genres==='18'))
assert.equal(x.body.items.length,2)
x=await run({kind:'all',cursor:{movie:3,tv:null}})
assert.equal(x.calls.length,1);assert.equal(x.calls[0].params.page,'3');assert.equal(x.body.next,null)
console.log('PASS provider ranking, filters, independent cursors, end of results')
x=await run({kind:'movie',sort:'name',query:'interstellar',cursor:{movie:501,tv:null}})
assert.equal(x.calls.length,0);assert.equal(x.body.next,null)
member=false
x=await run({kind:'movie'});assert.equal(x.status,403);assert.equal(x.calls.length,0)
member=true;loggedIn=false
x=await run({kind:'movie'});assert.equal(x.status,401);assert.equal(x.calls.length,0)
console.log('PASS bounded requests and existing private member authorization')
