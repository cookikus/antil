import React,{useState,useEffect} from 'react'
import type {Session} from '@supabase/supabase-js'
import {cloud,production,member,snapshot,type Snapshot} from './cloud'
import type {Person} from './data'
export type ClubSession={person:Person;initial:Snapshot}
export function AuthGate({children,logo}:{children:(club?:ClubSession)=>React.ReactNode;logo:React.ReactNode}){
 const [session,setSession]=useState<Session|null>(null),[loading,setLoading]=useState(production),[checked,setChecked]=useState(false),[club,setClub]=useState<ClubSession>(),[error,setError]=useState('')
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false)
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
  if(session){await cloud.auth.signOut();setBusy(false);return}
  const {error}=await cloud.auth.signInWithPassword({email:email.trim(),password})
  setPassword('');if(error)setError('Не удалось войти. Проверь данные аккаунта и попробуй ещё раз.');setBusy(false)
 }
 return <div className="auth-shell"><div className="auth-panel">{logo}<h1>Ваш личный кинозал</h1>{!cloud?<p>ANTIL ещё не подключён к облаку. Публикация закрыта до завершения настройки.</p>:loading?<p>Подключение к ANTIL…</p>:<form onSubmit={login}><p>{session?'Не удалось загрузить клуб. Выйди и попробуй снова.':'Вход только для участников ANTIL.'}</p>{!session&&<><label>Email<input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Email"/></label><label>Пароль<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Пароль"/></label></>}{error&&<p className="auth-error" role="alert">{error}</p>}<button className="primary" disabled={busy} type="submit">{busy?'Подключение…':session?'Выйти':'Войти'}</button></form>}</div></div>
}
