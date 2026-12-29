import {createClient,type Session} from '@supabase/supabase-js'
import type {DemoState,Entry,Lang,Person,Title,TierList,Collection,Kind} from './data'
const url=import.meta.env.VITE_SUPABASE_URL?.trim(),key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
export const production=true
export const cloud=url&&key?createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}):null
export type Activity={id:number;owner:Person;title_id:string;kind:string;score?:number;created_at:string}
export type Snapshot={state:DemoState;titles:Title[];activity:Activity[];preferences:Record<string,unknown>|null;members:Partial<Record<Person,Record<Lang,string>>>}
export const emptyState=():DemoState=>({entries:{a:{},b:{}},shared:[],recommendations:{a:[],b:[]},tiers:[],collections:[]})
const db=()=>{if(!cloud)throw Error('Cloud not configured');return cloud}
const result=<T,>(r:{data:T|null;error:any}):T=>{if(r.error)throw Error(r.error.message||'Request failed');return r.data as T}
export async function member(session:Session):Promise<Person|null>{
 const x=result(await db().from('members').select('slot').eq('user_id',session.user.id).maybeSingle()) as {slot:string}|null
 return x?.slot==='a'||x?.slot==='b'?x.slot:null
}
export async function snapshot(person:Person):Promise<Snapshot>{
 const c=db()
 const [entries,shared,recs,tiers,collections,titles,activity,prefs,members]=await Promise.all([
  c.from('entries').select('owner,title_id,data').limit(10000),c.from('shared_items').select('title_id').limit(10000),
  c.from('recommendations').select('recipient,title_id').limit(10000),c.from('tier_lists').select('id,owner,data'),c.from('collections').select('id,owner,data'),
  c.from('catalog_titles').select('data').limit(10000),c.from('activity').select('*').order('created_at',{ascending:false}).limit(50),c.from('preferences').select('data').eq('owner',person).maybeSingle(),c.from('members').select('slot,display_name_ru,display_name_uk,display_name_en')])
 const state=emptyState()
 for(const r of result(entries)||[])if(r.owner==='a'||r.owner==='b')state.entries[r.owner as Person][r.title_id]=r.data as Entry
 state.shared=(result(shared)||[]).map(r=>r.title_id)
 for(const r of result(recs)||[])if(r.recipient==='a'||r.recipient==='b')state.recommendations[r.recipient as Person].push(r.title_id)
 state.tiers=(result(tiers)||[]).map(r=>({...r.data,id:r.id,owner:r.owner}) as TierList)
 state.collections=(result(collections)||[]).map(r=>({...r.data,id:r.id,owner:r.owner}) as Collection)
 return {state,titles:(result(titles)||[]).map(r=>r.data as Title),activity:(result(activity)||[]) as Activity[],preferences:result(prefs)?.data??null,members:Object.fromEntries((result(members)||[]).map(m=>[m.slot,{ru:m.display_name_ru,uk:m.display_name_uk,en:m.display_name_en}]))}
}
async function invoke<T>(body:unknown):Promise<T>{
 const r=await db().functions.invoke('catalog',{body:body as Record<string,unknown>})
 if(r.error)throw Error('Catalog request failed. Try again later.')
 if(r.data?.error)throw Error(r.data.error)
 return r.data as T
}
export type CatalogCursor={movie:number|null;tv:number|null}
export type CatalogOptions={kind:'all'|Kind;sort:'default'|'top'|'year'|'name';genre:string;year:string;cursor?:CatalogCursor}
export type CatalogResult={items:Title[];next:CatalogCursor|null}
export const findTitles=async(query:string,lang:Lang,options:CatalogOptions):Promise<CatalogResult>=>invoke<CatalogResult>({action:'browse',query,lang,...options})
export const getTitle=async(id:string,lang:Lang)=>(await invoke<{item:Title}>({action:'detail',id,lang})).item
export const patchEntry=async(id:string,patch:Partial<Entry>)=>{result(await db().rpc('patch_entry',{p_title_id:id,p_patch:patch}))}
export const setShared=async(id:string,active:boolean)=>{if(active)result(await db().from('shared_items').upsert({title_id:id},{onConflict:'title_id',ignoreDuplicates:true}));else result(await db().from('shared_items').delete().eq('title_id',id))}
export const sendRec=async(id:string,from:Person,to:Person)=>{result(await db().from('recommendations').upsert({sender:from,recipient:to,title_id:id},{ignoreDuplicates:true}))}
export const saveTier=async(tier:TierList)=>{result(await db().from('tier_lists').upsert({id:tier.id,owner:tier.owner,data:tier}))}
export const saveCollection=async(c:Collection)=>{result(await db().from('collections').upsert({id:c.id,owner:c.owner,data:c}))}
export const savePreferences=async(person:Person,prefs:Record<string,unknown>)=>{result(await db().from('preferences').upsert({owner:person,data:prefs}))}
