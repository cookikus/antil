import {createClient} from 'npm:@supabase/supabase-js@2'
const origin='https://cookikus.github.io'
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type, x-region, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'}
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}})
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors})
 if(req.method!=='POST')return json({error:'Method not allowed'},405)
 if(req.headers.get('Origin')!==origin)return json({error:'Access denied'},403)
 try{
  if(Number(req.headers.get('content-length')||0)>4096)return json({error:'Invalid input'},400)
  const raw=await req.text();if(raw.length>4096)return json({error:'Invalid input'},400)
  const b=JSON.parse(raw),code=String(b.code||'').trim().toLowerCase(),email=String(b.email||'').trim().toLowerCase(),password=String(b.password||'')
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(code)||email.length>254||!/^\S+@\S+\.\S+$/.test(email)||password.length<12||new TextEncoder().encode(password).length>72)return json({error:'Invalid input'},400)
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code)))).map(x=>x.toString(16).padStart(2,'0')).join('')
  const c=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}})
  const {data,error}=await c.from('club_invites').select('expires_at,consumed_at').eq('token_hash',hash).maybeSingle()
  if(error||!data||data.consumed_at||new Date(data.expires_at).getTime()<=Date.now())return json({error:'Invitation invalid or expired'},403)
  // The trigger normally enrolls the member. Explicit completion also covers Auth deployments that skip triggers.
  const {data:created,error:createError}=await c.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{antil_invite_hash:hash}})
  if(createError||!created.user?.id)return json({error:'Activation failed. Invitation may be used or email unavailable.'},409)
  const {data:enrolled,error:enrollError}=await c.rpc('complete_antil_enrollment',{p_user_id:created.user.id})
  if(enrollError||enrolled!==true)return json({error:'Account created but enrollment could not be verified. Contact the club administrator.'},503)
  return json({ok:true})
 }catch{return json({error:'Activation failed'},400)}
})
