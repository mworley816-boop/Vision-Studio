"use client";
import {Clapperboard,ArrowRight} from 'lucide-react';
import {useState} from 'react';
import {browserClient} from '../../lib/cloud/browser';
export default function LoginPage(){
 const [visible,setVisible]=useState(false);
 const [email,setEmail]=useState('');const [password,setPassword]=useState('');const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);
 async function signIn(event:React.FormEvent){event.preventDefault();setBusy(true);setMessage('');try{const client=browserClient();const {error}=await client.auth.signInWithPassword({email,password});if(error)throw new Error(error.code==='invalid_credentials'?'Check your email and password, then try again.':error.message);const {data,error:ownerError}=await client.from('studio_owners').select('user_id').maybeSingle();if(ownerError||!data){await client.auth.signOut();throw new Error('This account is not authorized for Vision Studio');}window.location.assign('/cloud');}catch(error){setMessage(error instanceof Error?error.message:'Sign in failed');}finally{setBusy(false)}}
 return <main className="accessPage">
  <form className="accessCard" onSubmit={signIn}>
   <div className="accessBrand"><Clapperboard aria-hidden="true" size={25}/> VISION STUDIO</div>
   <h1>Sign in</h1>
   <p>Open your private workspace.</p>
   <label htmlFor="studio-email">Email</label>
   <input id="studio-email" required type="email" autoComplete="username" spellCheck={false} autoCapitalize="none" value={email} onChange={e=>setEmail(e.target.value)}/>
   <label htmlFor="studio-password">Password</label>
   <div className="passwordField">
    <input id="studio-password" required type={visible?'text':'password'} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/>
    <button type="button" onClick={()=>setVisible(!visible)} aria-label={visible?'Hide password':'Show password'}>{visible?'Hide':'Show'}</button>
   </div>
   {message&&<p className="signError" role="alert">{message}</p>}
   <button className="goldAction" disabled={busy} type="submit">{busy?'Signing in…':'Sign in'}<ArrowRight size={19} aria-hidden="true"/></button>
   <details><summary>Need help signing in?</summary><p>Use the email linked to your studio. Only an administrator can grant owner access.</p></details>
  </form>
 </main>
}
