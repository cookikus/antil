import React,{useState,useEffect} from 'react'
import type {Session} from '@supabase/supabase-js'
import {cloud,production,member,snapshot,type Snapshot} from './cloud'
import type {Person} from './data'
export type ClubSession={person:Person;initial:Snapshot}
export function AuthGate({children,logo}:{children:(club?:ClubSession)=>React.ReactNode;logo:React.ReactNode}){
 const [session,setSession]=useState<Session|null>(null),[loading,setLoading]=useState(production),[checked,setChecked]=useState(false),[club,setClub]=useState<ClubSession>(),[error,setError]=useState('')
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false)
 const [code,setCode]=useState(()=>new URLSearchParams(window.location.hash.slice(1)).get('setup')??'')
 const [activating,setActivating]=useState(()=>!!new URLSearchParams(window.location.hash.slice(1)).get('setup'))
 const [confirmPassword,setConfirmPassword]=useState('')
 useEffect(()=>{if(new URLSearchParams(window.location.hash.slice(1)).has('setup'))window.history.replaceState(null,'',window.location.pathname+window.location.search)},[])

 useEffect(()=>{
  if(!cloud)return
  let active=true
  cloud.auth.getSession().then(({data})=>{if(active){setSession(data.session);setChecked(true)}}).catch(()=>{if(active){setChecked(true);setError('Не удалось подключиться. Попробуй ещё раз.')}})
  const {data}=cloud.auth.onAuthStateChange((_event,s)=>{if(active){setSession(s);setChecked(true)}})
  return ()=>{active=false;data.subscription.unsubscribe()}
 },[])
 const uid=session?.user.id
 useEffect(()=>{
  if(!cloud||!checked)return
  let active=true
  if(!session){setClub(undefined);setLoading(false);return}
  setLoading(true)
  ;(async()=>{try{
   const person=await member(session)
   if(!person){await cloud!.auth.signOut();throw Error('Доступ открыт только для участников ANTIL.')}
   const initial=await snapshot(person)
   if(active){setClub({person,initial});setError('')}
  }catch(e){if(active){setClub(undefined);setError(e instanceof Error?e.message:'Ошибка подключения.')}}finally{if(active)setLoading(false)}})()
  return()=>{active=false}
 },[uid,checked])
 if(!production)return <>{children()}</>
 if(club&&session&&!loading)return <React.Fragment key={club.person}>{children(club)}</React.Fragment>
 const login=async(e:React.FormEvent)=>{
  e.preventDefault();if(!cloud||busy)return;setBusy(true);setError('')
  try{
   if(session){await cloud.auth.signOut();return}
   if(activating){
    if(!code.trim()||password.length<12||new TextEncoder().encode(password).length>72||password!==confirmPassword){setError('Введи код приглашения и одинаковые пароли (не менее 12 символов).');return}
    const r=await cloud.functions.invoke('club-setup',{body:{code:code.trim(),email:email.trim(),password}})
    if(r.error||!r.data?.ok){setError('Не удалось активировать приглашение. Проверь код, пароль и email. Возможно, код уже использован.');return}
    setActivating(false);setCode('');setConfirmPassword('')
    const {error:signError}=await cloud.auth.signInWithPassword({email:email.trim(),password})
    if(signError)setError('Аккаунт создан. Попробуй войти с выбранным email и паролем.')
   }else{
    const {error:signError}=await cloud.auth.signInWithPassword({email:email.trim(),password})
    if(signError)setError('Не удалось войти. Проверь данные аккаунта и попробуй ещё раз.')
   }
  }catch{setError('Не удалось подключиться. Попробуй ещё раз.')}finally{setPassword('');setConfirmPassword('');setBusy(false)}
 }
 return <div className="auth-shell"><div className="auth-panel">{logo}<h1>{activating?'Активация приглашения':'Ваш личный кинозал'}</h1>{!cloud?<p>ANTIL ещё не подключён к облаку. Публикация закрыта до завершения настройки.</p>:loading?<p>Подключение к ANTIL…</p>:<form onSubmit={login}><p>{session?'Не удалось загрузить клуб. Выйди и попробуй снова.':activating?'Придумай данные для личного аккаунта. Приглашение можно использовать только один раз.':'Вход только для участников ANTIL.'}</p>{!session&&<>{activating&&<label>Код приглашения<input required type="password" autoComplete="off" value={code} onChange={e=>setCode(e.target.value)} placeholder="Одноразовый код"/></label>}<label>Email<input required type="email" maxLength={254} autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Email"/></label><label>Пароль<input required type="password" minLength={activating?12:undefined} autoComplete={activating?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder={activating?'Не менее 12 символов':'Пароль'}/></label>{activating&&<label>Повтори пароль<input required type="password" minLength={12} autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} placeholder="Повтори пароль"/></label>}</>}{error&&<p className="auth-error" role="alert">{error}</p>}<button className="primary" disabled={busy} type="submit">{busy?'Подключение…':session?'Выйти':activating?'Активировать аккаунт':'Войти'}</button>{!session&&<button className="outline" type="button" disabled={busy} onClick={()=>{setActivating(a=>!a);setError('');setPassword('');setConfirmPassword('')}}>{activating?'Уже есть аккаунт? Войти':'Первый вход по приглашению'}</button>}</form>}</div></div>
}
