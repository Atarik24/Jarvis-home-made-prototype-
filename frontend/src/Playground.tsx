import { useEffect, useRef, useState } from 'react'
import { api, initApi, json, post } from './api'
import { readyLocalVoices, selectLocalVoice, spokenText } from './browserVoice'
import { MemoNeuralCore } from './NeuralCore'
import { Icon } from './Visuals'
import type { Mode } from './types'
import './playground.css'

type Turn={role:'user'|'assistant';text:string}
type Voice='builtin'|'fish'|'off'

export function Playground({openLocal}:{openLocal:()=>void}) {
  const [ready,setReady]=useState(false),[local,setLocal]=useState(false)
  const [groq,setGroq]=useState(''),[fish,setFish]=useState(''),[voiceId,setVoiceId]=useState('')
  const [voice,setVoice]=useState<Voice>('builtin'),[showKeys,setShowKeys]=useState(false)
  const [entered,setEntered]=useState(false),[input,setInput]=useState(''),[turns,setTurns]=useState<Turn[]>([])
  const [mode,setMode]=useState<Mode>('IDLE'),[notice,setNotice]=useState('')
  const controller=useRef<AbortController|null>(null), player=useRef<HTMLAudioElement|null>(null)
  const audioUrl=useRef(''), bottom=useRef<HTMLDivElement>(null), generation=useRef(0)

  useEffect(()=>{
    let live=true
    initApi().then(()=>json<{local_dashboard:boolean}>('/try/info')).then(info=>{
      if(live){setLocal(info.local_dashboard);setReady(true)}
    }).catch(()=>{if(live)setNotice('Server belum terhubung. Muat ulang halaman untuk mencoba lagi.')})
    window.speechSynthesis?.getVoices()
    return()=>{live=false;generation.current++;controller.current?.abort();player.current?.pause();window.speechSynthesis?.cancel();if(audioUrl.current)URL.revokeObjectURL(audioUrl.current)}
  },[])
  useEffect(()=>{bottom.current?.scrollIntoView({block:'nearest',behavior:'smooth'})},[turns])

  function stop() {
    generation.current++;controller.current?.abort();controller.current=null
    player.current?.pause();player.current=null
    window.speechSynthesis?.cancel()
    if(audioUrl.current){URL.revokeObjectURL(audioUrl.current);audioUrl.current=''}
    setMode('IDLE')
  }
  function leave() {
    stop();setEntered(false);setTurns([]);setInput('');setGroq('');setFish('');setVoiceId('');setNotice('');setShowKeys(false)
  }
  function enter(e:React.FormEvent) {
    e.preventDefault()
    if(!/^gsk_[A-Za-z0-9_-]{16,200}$/.test(groq.trim())){setNotice('Masukkan Groq API key yang valid.');return}
    if(voice==='fish'&&!/^sk-fish-[A-Za-z0-9_-]{16,200}$/.test(fish.trim())){setNotice('Masukkan Fish Audio API key yang valid.');return}
    setGroq(groq.trim());setFish(fish.trim());setNotice('');setEntered(true)
  }
  async function speak(text:string,gen:number) {
    if(voice==='off'||!text||gen!==generation.current)return
    if(voice==='builtin') {
      const voices=await readyLocalVoices()
      if(gen!==generation.current)return
      const selected=selectLocalVoice(voices,'')
      if(!selected||typeof SpeechSynthesisUtterance==='undefined'){setNotice('Suara lokal tidak tersedia di browser ini. Jawaban teks tetap bisa dibaca.');return}
      const u=new SpeechSynthesisUtterance(spokenText(text).slice(0,3000))
      u.voice=selected;u.lang=selected.lang;u.rate=.97;u.pitch=.9
      u.onend=()=>{if(gen===generation.current)setMode('IDLE')}
      u.onerror=()=>{if(gen===generation.current){setMode('IDLE');setNotice('Pemutaran suara lokal gagal.')}}
      setMode('SPEAKING');window.speechSynthesis.speak(u)
      return
    }
    setMode('SPEAKING')
    try {
      const c=new AbortController();controller.current=c
      const r=await api('/try/voice',{...post({text:text.slice(0,3000),voice_id:voiceId}),headers:{'X-Fish-Key':fish},signal:c.signal})
      const blob=await r.blob()
      if(gen!==generation.current)return
      controller.current=null;audioUrl.current=URL.createObjectURL(blob)
      const a=new Audio(audioUrl.current);player.current=a
      const finish=()=>{if(gen===generation.current){setMode('IDLE');if(audioUrl.current)URL.revokeObjectURL(audioUrl.current);audioUrl.current='';player.current=null}}
      a.onended=finish;a.onerror=()=>{finish();setNotice('Audio Fish gagal diputar.')}
      await a.play()
    } catch(e) {
      if(gen===generation.current){controller.current=null;setMode('IDLE');setNotice('Suara Fish gagal. '+(e as Error).message)}
    }
  }
  async function send(e:React.FormEvent) {
    e.preventDefault()
    const text=input.trim()
    if(!text||mode!=='IDLE')return
    const gen=++generation.current,c=new AbortController();controller.current=c
    const history=turns.filter(t=>t.text).slice(-12)
    setTurns([...history,{role:'user',text},{role:'assistant',text:''}]);setInput('');setNotice('');setMode('THINKING')
    let answer=''
    try {
      const r=await api('/try/chat',{...post({text,history}),headers:{'X-Groq-Key':groq},signal:c.signal})
      const reader=r.body!.getReader(),decoder=new TextDecoder();let buffer=''
      try {
        while(true) {
          const {value,done}=await reader.read();if(done)break
          buffer+=decoder.decode(value,{stream:true})
          let end:number
          while((end=buffer.indexOf('\n\n'))>=0) {
            const frame=buffer.slice(0,end);buffer=buffer.slice(end+2)
            if(!frame.startsWith('data: '))continue
            const event=JSON.parse(frame.slice(6))
            if(event.type==='error')throw new Error(event.error||'Permintaan gagal.')
            if(event.type==='text'){
              answer+=event.text||''
              const current=answer
              if(gen===generation.current)setTurns(v=>[...v.slice(0,-1),{role:'assistant',text:current}])
            }
          }
        }
      } finally {reader.releaseLock()}
      if(gen!==generation.current)return
      controller.current=null;setMode('IDLE');await speak(answer,gen)
    } catch(e) {
      if(gen===generation.current){controller.current=null;setMode('IDLE');setNotice((e as Error).message);if(!answer)setTurns(v=>v.slice(0,-1))}
    }
  }

  return <main className="pg-shell">
    <header className="pg-header"><div className="pg-brand"><span className="pg-mark"><Icon name="pulse" size={24}/></span><span>JARVIS</span></div>
      <div className="pg-header-right"><span className="pg-badge"><i/> INTERACTIVE LAB</span>{local&&<button className="pg-quiet" onClick={()=>{leave();openLocal()}}>Dashboard lokal <Icon name="chevron" size={15}/></button>}</div>
    </header>
    {!entered ? <div className="pg-landing">
      <section className="pg-intro"><div className="pg-kicker"><span/> PERSONAL AI WORKSPACE</div>
        <h1>Asisten AI Anda,<br/><em>siap digunakan.</em></h1>
        <p>Mulai percakapan dengan JARVIS menggunakan Groq API key milik Anda. Pilih suara bawaan yang cepat atau sambungkan Fish Audio.</p>
        <div className="pg-core"><MemoNeuralCore state="IDLE" quality="low"/></div>
        <div className="pg-features"><span><Icon name="terminal" size={16}/> Chat & tool cuaca</span><span><Icon name="volume" size={16}/> Pilihan suara</span><span><Icon name="shield" size={16}/> Kunci sesi</span></div>
      </section>
      <section className="pg-card"><div className="pg-step">01 / KONFIGURASI</div><h2>Mulai sesi</h2><p className="pg-muted">Masukkan kunci Anda untuk menghubungkan model.</p>
        <form onSubmit={enter}>
          <label className="pg-label">Groq API key <span>Wajib</span><input type={showKeys?'text':'password'} value={groq} onChange={e=>setGroq(e.target.value)} placeholder="gsk_…" autoComplete="off" spellCheck={false} required/></label>
          <a className="pg-link" href="https://console.groq.com/keys" target="_blank" rel="noreferrer">Dapatkan Groq API key ↗</a>
          <fieldset className="pg-voices"><legend>Suara JARVIS</legend>
            {([['builtin','JARVIS bawaan','Suara sistem lokal · tanpa API key'],['fish','Fish Audio','Suara cloud dengan kunci sendiri'],['off','Teks saja','Tanpa pemutaran suara']] as const).map(([id,title,desc])=><label className={'pg-option '+(voice===id?'chosen':'')} key={id}>
              <input type="radio" name="voice" value={id} checked={voice===id} onChange={()=>setVoice(id)}/><span><strong>{title}</strong><small>{desc}</small></span>{id==='builtin'&&<b>DEFAULT</b>}
            </label>)}
          </fieldset>
          {voice==='fish'&&<div className="pg-fish-fields"><label className="pg-label">Fish Audio API key<input type={showKeys?'text':'password'} value={fish} onChange={e=>setFish(e.target.value)} placeholder="sk-fish-…" autoComplete="off" required/></label>
            <label className="pg-label">Voice ID <span>Opsional</span><input value={voiceId} onChange={e=>setVoiceId(e.target.value)} placeholder="Voice ID Fish" pattern="[A-Za-z0-9_-]*" maxLength={100}/></label>
            <a className="pg-link" href="https://fish.audio/" target="_blank" rel="noreferrer">Buka Fish Audio ↗</a></div>}
          <label className="pg-check"><input type="checkbox" checked={showKeys} onChange={e=>setShowKeys(e.target.checked)}/> Tampilkan API key</label>
          {notice&&<p className="pg-alert" role="alert">{notice}</p>}
          <button className="pg-primary" disabled={!ready} type="submit">Masuk ke JARVIS <Icon name="chevron" size={18}/></button>
        </form>
        <p className="pg-privacy"><Icon name="shield" size={17}/> Kunci hanya dipakai selama sesi tab ini dan dikirim ke server untuk meneruskan permintaan ke penyedia. Suara bawaan memakai suara perangkat.</p>
      </section>
    </div> : <section className="pg-chat pg-card">
      <div className="pg-chat-head"><div><div className="pg-step">PLAYGROUND / {voice==='builtin'?'LOCAL VOICE':voice==='fish'?'FISH AUDIO':'TEXT'}</div><h2>Chat JARVIS</h2></div><button className="pg-quiet" onClick={leave}>Akhiri sesi</button></div>
      <div className="pg-messages" aria-live="polite"><div className="pg-message assistant"><small>JARVIS</small><p>Halo. Ada yang bisa saya bantu?</p></div>
        {turns.map((t,i)=><div className={'pg-message '+t.role} key={i}><small>{t.role==='user'?'ANDA':'JARVIS'}</small><p>{t.text||'Sedang memproses…'}</p></div>)}<div ref={bottom}/></div>
      {notice&&<p className="pg-alert" role="alert">{notice}</p>}
      <form className="pg-compose" onSubmit={send}><input value={input} onChange={e=>setInput(e.target.value)} placeholder="Tulis pesan untuk JARVIS…" maxLength={4000} aria-label="Pesan"/>
        {mode!=='IDLE'?<button type="button" onClick={stop}>Stop</button>:<button className="pg-primary" type="submit" disabled={!input.trim()}>Kirim <Icon name="send" size={16}/></button>}
      </form>
    </section>}
    <footer className="pg-footer"><span>JARVIS / PERSONAL INTELLIGENCE</span><span>PLAYGROUND · V1.0</span></footer>
  </main>
}
