'use client';
import {useState} from 'react';
import {designs,designRequest} from '../lib/cloud/voice-design.mjs';

export function VoiceDirections(){
  const [message,setMessage]=useState('');
  return <section>
    <h2>Blooming Burrow · New voice auditions</h2>
    <p>Three performance directions per role. These are scripts for adult cartoon performers. Audio is pending. Mama and Ms. Twirlwind keep their current voices.</p>
    {designs.map(d=><details key={d.role} style={{padding:'14px 0',borderBottom:'1px solid #aaa6'}}>
      <summary style={{cursor:'pointer'}}><strong>{d.role}</strong> · {d.options.map(o=>o[0]).join(' / ')}</summary>
      <blockquote>“{d.text}”</blockquote>
      {d.options.map(([title],i)=>{
        const request=designRequest(d.role,i);
        return <div key={title}><h3>{title}</h3><p>{request.voice_description}</p>
          <button className="smallAction" onClick={async()=>{
            try{await navigator.clipboard.writeText(request.voice_description);setMessage(d.role+' · '+title+' direction copied.');}
            catch{setMessage('Select the text above to copy it.');}
          }}>Copy direction</button>
        </div>;
      })}
    </details>)}
    <p aria-live="polite">{message}</p>
  </section>;
}
