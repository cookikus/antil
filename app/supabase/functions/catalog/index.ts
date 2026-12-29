// TMDB read access token stored ONLY as a Supabase Edge Function secret named TMDB_READ_TOKEN.
// No arbitrary URLs or endpoints can be proxied. The caller must be an authenticated club member.
import {createClient} from 'npm:@supabase/supabase-js@2'
const cors={'Access-Control-Allow-Origin':'https://cookikus.github.io','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type, x-region, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version','Access-Control-Allow-Methods':'POST, OPTIONS'}
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}})
const base='https://api.themoviedb.org/3'
const languages={ru:'ru-RU',uk:'uk-UA',en:'en-US'} as const
type Lang=keyof typeof languages
const names={ru:{movie:'Фильм',tv:'Сериал'},uk:{movie:'Фільм',tv:'Серіал'},en:{movie:'Movie',tv:'Series'}}
const loc=(value:string)=>({ru:value,uk:value,en:value})
const path=(p:unknown)=>typeof p==='string'&&/^\/[A-Za-z0-9_.-]+$/.test(p)?p:undefined
const art=(p:unknown,size:string)=>path(p)?'https://image.tmdb.org/t/p/'+size+path(p):undefined
const genresByMedia:Record<string,{movie?:string;tv?:string}>={
 action:{movie:'28|12',tv:'10759'},comedy:{movie:'35',tv:'35'},drama:{movie:'18',tv:'18'},crime:{movie:'80',tv:'80'},documentary:{movie:'99',tv:'99'},family:{movie:'10751',tv:'10751'},fantasy:{movie:'14|878',tv:'10765'},mystery:{movie:'9648',tv:'9648'},war:{movie:'10752',tv:'10768'},western:{movie:'37',tv:'37'},horror:{movie:'27'},romance:{movie:'10749'},thriller:{movie:'53'},history:{movie:'36'},music:{movie:'10402'},animation:{movie:'16',tv:'16'},kids:{tv:'10762'}
}
const kinds=['all','movie','series','anime','animation']
const sorts:Record<string,{movie:string;tv:string}>={
 default:{movie:'popularity.desc',tv:'popularity.desc'},top:{movie:'vote_average.desc',tv:'vote_average.desc'},year:{movie:'primary_release_date.desc',tv:'first_air_date.desc'},name:{movie:'title.asc',tv:'name.asc'}
}
const classify=(m:any,type:'movie'|'tv')=>{const animation=m.genre_ids?.includes(16)||m.genres?.some((g:any)=>g.id===16);return animation?(m.original_language==='ja'?'anime':'animation'):type==='tv'?'series':'movie'}
const short=(m:any,type:'movie'|'tv',lang:Lang)=>{
 const name=m.title||m.name||m.original_title||m.original_name||'—'
 const title=loc(m.original_title||m.original_name||name); title[lang]=name
 return {id:'tmdb:'+type+':'+m.id,title,year:Number((m.release_date||m.first_air_date||'').slice(0,4))||0,kind:classify(m,type),genres:{ru:names.ru[type],uk:names.uk[type],en:names.en[type]},description:loc(m.overview||''),posterUrl:art(m.poster_path,'w500'),backdropUrl:art(m.backdrop_path,'w1280'),backdrop:!!m.backdrop_path,tmdbRating:typeof m.vote_average==='number'&&m.vote_count>0?m.vote_average:undefined,tmdbVotes:m.vote_count,popularity:m.popularity,releaseDate:m.release_date||m.first_air_date||undefined}
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS') return new Response(null,{headers:cors})
 if(req.method!=='POST')return json({error:'Method not allowed'},405)
 try{
  const authorization=req.headers.get('Authorization')??''
  const url=Deno.env.get('SUPABASE_URL')!, anon=Deno.env.get('SUPABASE_ANON_KEY')!
  const client=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false}})
  const {data:{user},error}=await client.auth.getUser()
  if(error||!user)return json({error:'Sign in required'},401)
  const {data:member}=await client.from('members').select('slot').eq('user_id',user.id).maybeSingle()
  if(!member)return json({error:'Access denied'},403)
  const token=Deno.env.get('TMDB_READ_TOKEN')
  if(!token)return json({error:'Catalog is not configured yet'},503)
  const get=async(endpoint:string,query:Record<string,string>={})=>{
   const res=await fetch(base+endpoint+'?'+new URLSearchParams(query),{headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:AbortSignal.timeout(12000)})
   if(!res.ok)throw new Error('Catalog provider unavailable ('+res.status+')')
   return await res.json()
  }
  const b=await req.json(),lang:Lang=(['ru','uk','en'] as const).includes(b.lang)?b.lang:'ru',language=languages[lang]
  if(b.action==='browse'){
   const q=String(b.query||'').trim().slice(0,120)
   const kind=kinds.includes(b.kind)?b.kind:'all'
   const sort=Object.prototype.hasOwnProperty.call(sorts,b.sort)?b.sort:'default'
   const genre=typeof b.genre==='string'&&Object.prototype.hasOwnProperty.call(genresByMedia,b.genre)?b.genre:''
   const year=/^\d{4}$/.test(String(b.year))&&Number(b.year)>=1870&&Number(b.year)<=2100?String(b.year):''
   const types:('movie'|'tv')[]=kind==='movie'?['movie']:kind==='series'?['tv']:['movie','tv']
   const next:{movie:number|null;tv:number|null}={movie:null,tv:null}
   const parts=await Promise.all(types.map(async type=>{
    const ids=genre?genresByMedia[genre][type]:undefined
    if(genre&&!ids)return []
    if((kind==='movie'||kind==='series')&&genre==='animation')return []
    const rawPage=b.cursor==null?1:b.cursor[type]
    if(typeof rawPage!=='number'||!Number.isInteger(rawPage)||rawPage<1||rawPage>500)return []
    const params:Record<string,string>={language,include_adult:'false',page:String(rawPage)}
    if(year)params[type==='movie'?'primary_release_year':'first_air_date_year']=year
    if(q)params.query=q
    else {
     params.sort_by=sorts[sort][type]
     if(sort==='top')params['vote_count.gte']='100'
     if(kind==='movie'||kind==='series')params.without_genres='16'
     if(kind==='anime')params.with_original_language='ja'
     if(kind==='anime'||kind==='animation'){
      params.with_genres='16'
      // TMDB uses AND between comma groups; when the selected genre is an OR pair,
      // filter that pair locally to avoid mixing AND/OR semantics differently.
      if(ids&&ids!=='16'&&!ids.includes('|'))params.with_genres+=','+ids
     }else if(ids)params.with_genres=ids
    }
    const data=await get((q?'/search/':'/discover/')+type,params)
    const total=Math.min(500,Number(data.total_pages)||0)
    if(rawPage<total)next[type]=rawPage+1
    return (Array.isArray(data.results)?data.results:[]).filter((m:any)=>{
     if(m.adult||!m.id)return false
     if(kind!=='all'&&classify(m,type)!==kind)return false
     if(ids&&!ids.split('|').some(id=>m.genre_ids?.includes(Number(id))))return false
     return true
    }).map((m:any)=>short(m,type,lang))
   }))
   const items=parts.flat()
   return json({items,next:next.movie||next.tv?next:null})
  }
  if(b.action==='search'||b.action==='popular'){
   const q=String(b.query||'').trim().slice(0,120)
   if(b.action==='search'&&!q)return json({items:[]})
   const result=await get(b.action==='search'?'/search/multi':'/trending/all/week',{language,include_adult:'false',...(q?{query:q}:{})})
   return json({items:(result.results||[]).filter((m:any)=>['movie','tv'].includes(m.media_type)&&!m.adult).map((m:any)=>short(m,m.media_type,lang))})
  }
  if(b.action==='detail'){
   const match=/^tmdb:(movie|tv):([1-9][0-9]{0,10})$/.exec(String(b.id))
   if(!match)return json({error:'Invalid title'},400)
   const type=match[1] as 'movie'|'tv',endpoint='/'+type+'/'+match[2]
   const admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}})
   const {data:cached}=await admin.from('catalog_titles').select('data,updated_at').eq('id',b.id).maybeSingle()
   if(cached&&Date.now()-new Date(cached.updated_at).getTime()<86400000)return json({item:cached.data})
   const localized=await Promise.all((Object.keys(languages) as Lang[]).map(async l=>[l,await get(endpoint,{language:languages[l],append_to_response:'videos,external_ids,credits'})] as const))
   const map=Object.fromEntries(localized),en=map.en
   if(en.adult)return json({error:'Title unavailable'},404)
   const item:any=short(map[lang],type,lang)
   for(const l of Object.keys(languages) as Lang[]){
    const d=map[l]; item.title[l]=d.title||d.name||item.title[l];item.description[l]=d.overview||en.overview||'';item.genres[l]=(d.genres||[]).map((g:any)=>g.name).join(' · ')
   }
   item.runtime=en.runtime||en.episode_run_time?.[0]
   item.director=en.credits?.crew?.find((c:any)=>c.job==='Director')?.name
   item.seasons=(en.seasons||[]).filter((s:any)=>s.season_number>0&&s.episode_count>0).map((s:any)=>({number:s.season_number,episodes:s.episode_count,name:s.name}))
   if(item.seasons.length){item.season=item.seasons[0].number;item.episodes=item.seasons[0].episodes}
   item.imdbId=en.imdb_id||en.external_ids?.imdb_id
   item.trailers={}
   for(const l of Object.keys(languages) as Lang[]){
    const vids=[...(map[l].videos?.results||[]),...(en.videos?.results||[])]
    const v=vids.find((v:any)=>v.site==='YouTube'&&v.type==='Trailer'&&v.official&&/^[\w-]{11}$/.test(v.key))||vids.find((v:any)=>v.site==='YouTube'&&v.type==='Trailer'&&/^[\w-]{11}$/.test(v.key))
    if(v)item.trailers[l]=v.key
   }
   // Optional OMDb key. Only display ratings actually returned by provider.
   const omdb=Deno.env.get('OMDB_API_KEY')
   if(omdb&&item.imdbId&&/^tt\d+$/.test(item.imdbId)){
    try{const r=await fetch('https://www.omdbapi.com/?'+new URLSearchParams({apikey:omdb,i:item.imdbId}),{signal:AbortSignal.timeout(5000)});if(r.ok){const data=await r.json();item.externalRatings=(data.Ratings||[]).filter((x:any)=>['Internet Movie Database','Rotten Tomatoes','Metacritic'].includes(x.Source))}}catch{}
   }
   const {error:saveError}=await admin.from('catalog_titles').upsert({id:item.id,data:item,updated_at:new Date().toISOString()})
   if(saveError)throw Error('Catalog record could not be saved')
   return json({item})
  }
  return json({error:'Unknown action'},400)
 }catch(e){console.error('catalog request failed',e instanceof Error?e.message:'unknown');return json({error:e instanceof Error&&e.message.startsWith('Catalog provider')?e.message:'Catalog unavailable'},502)}
})
