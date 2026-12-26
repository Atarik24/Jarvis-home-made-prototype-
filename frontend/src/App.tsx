import { useEffect, useRef, useState } from 'react'
import { api, initApi, json, post, streamChat, getToken } from './api'
import type { AgentEvent } from './api'
import { Icon, MemoWave as Wave } from './Visuals'
import { MemoNeuralCore as Core } from './NeuralCore'
import { usePlaybackGraph } from './playbackGraph'
import { useCorePreviewAudio } from './corePreviewAudio'
import { Settings } from './Settings'
import { useRecorder } from './voice'
import { readyLocalVoices, selectLocalVoice, spokenText, voiceMode } from './browserVoice'
import { transition } from './types'
import type { Config, Message, Mode, Reminder, System } from './types'
import './style.css'

const labels:Record<Mode,string>={IDLE:'Idle',LISTENING:'Listening',TRANSCRIBING:'Transcribing',THINKING:'Thinking',EXECUTING_TOOL:'Executing tool',SPEAKING:'Speaking',ERROR:'Error'}
const uid=()=>crypto.randomUUID()
const EMPTY_WAVE:number[]=[]
const safeSpeech=(s:string)=>spokenText(s).slice(0,3000)
function App() {
  const [config,setConfig]=useState<Config|null>(null),[connected,setConnected]=useState(false)
  const [system,setSystem]=useState<System|null>(null),[mode,setMode]=useState<Mode>('IDLE')
  const [messages,setMessages]=useState<Message[]>([]),[logs,setLogs]=useState<{text:string;time:string}[]>([])
  const [reminders,setReminders]=useState<Reminder[]>([]),[input,setInput]=useState('')
  const [settings,setSettings]=useState(false),[notice,setNotice]=useState(''),[now,setNow]=useState(new Date())
  const [micOn,setMicOn]=useState(false),[paused,setPaused]=useState(false)
  const [analyser,setAnalyser]=useState<AnalyserNode|null>(null)
  const [activeTool,setActiveTool]=useState<string|null>(null)
  const [preview,setPreview]=useState<Mode|null>(null),[previewPlaying,setPreviewPlaying]=useState(false)
  const [lowEffects,setLowEffects]=useState(false)
  const recorder=useRecorder()
  const playback=usePlaybackGraph(setAnalyser)
  const previewAudio=useCorePreviewAudio()
  const previewStates:Mode[]=['IDLE','LISTENING','TRANSCRIBING','THINKING','EXECUTING_TOOL','SPEAKING','ERROR']
  useEffect(()=>{
    if(!previewPlaying)return
    let i=0
    setPreview(previewStates[0])
    const timer=setInterval(()=>{
      i++
      if(i>=previewStates.length){setPreview('IDLE');setPreviewPlaying(false);return}
      setPreview(previewStates[i])
    },2200)
    return()=>clearInterval(timer)
  },[previewPlaying])
  const request=useRef<{id:string;controller:AbortController}|null>(null)
  const audio=useRef<HTMLAudioElement|null>(null),audioUrl=useRef(''),generation=useRef(0)
  const speechDone=useRef<(()=>void)|null>(null)
  const listening=useRef(false), hands=useRef(false), session=useRef(uid()), bottom=useRef<HTMLDivElement>(null)
  const modeRef=useRef<Mode>('IDLE'), configRef=useRef(config)
  configRef.current=config
  function state(to:Mode) { if(to!=='IDLE'){previewAudio.stop();setPreview(null);setPreviewPlaying(false)} const next=transition(modeRef.current,to);modeRef.current=next;setMode(next) }
  function reset() {modeRef.current='IDLE';setMode('IDLE');setActiveTool(null)}
  function log(text:string) {setLogs(v=>[{text,time:new Date().toLocaleTimeString('id-ID',{hour12:false})},...v].slice(0,30))}
  function error(text:string) {setNotice(text);state('ERROR');log('Error · '+text)}
  async function refreshReminders() {try{setReminders(await json<Reminder[]>('/reminders'))}catch{}}
  useEffect(()=>{
    let alive=true,ws:WebSocket|undefined,retries=0,timer:ReturnType<typeof setTimeout>|undefined
    const clock=setInterval(()=>setNow(new Date()),1000)
    function open() {
      if(!alive)return
      ws=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/ws/events',getToken())
      ws.onopen=()=>{if(alive){setConnected(true);retries=0}}
      ws.onmessage=e=>{try{const d=JSON.parse(e.data);if(d.type==='telemetry'&&alive)setSystem(d.system);if(d.type==='reminder'&&alive){setNotice('Pengingat · '+d.reminder.text);log('Pengingat · '+d.reminder.text)}}catch{}}
      ws.onclose=()=>{if(alive){setConnected(false);if(retries<5)timer=setTimeout(open,Math.min(1000*2**retries++,15000))}}
    }
    window.speechSynthesis?.getVoices()
    initApi().then(async()=>{const c=await json<Config>('/config/status');if(!alive)return;setConfig(c);log('Backend terhubung');open();await refreshReminders()})
      .catch(e=>{if(alive)setNotice(e.message)})
    return()=>{alive=false;clearInterval(clock);clearTimeout(timer);ws?.close();recorder.stop(true);audio.current?.pause();window.speechSynthesis?.cancel();request.current?.controller.abort()}
  },[])
  useEffect(()=>{bottom.current?.scrollIntoView({behavior:'smooth',block:'nearest'})},[messages])
  function stopAll() {
    generation.current++
    for(const m of messages) if(m.confirmation) void json("/confirm/cancel",post({token:m.confirmation.token})).catch(()=>{})
    setMessages(v=>v.map(m=>m.confirmation?{...m,confirmation:undefined,text:"Tindakan dibatalkan."}:m))
    hands.current=false;listening.current=false
    recorder.stop(true);previewAudio.stop();playback.dispose();setMicOn(false);setPreview(null);setPreviewPlaying(false)
    if(request.current){const r=request.current;request.current=null;r.controller.abort();void api('/cancel/'+r.id,post()).catch(()=>{})}
    if(audio.current){audio.current.pause();audio.current=null}
    if(audioUrl.current){URL.revokeObjectURL(audioUrl.current);audioUrl.current=''}
    window.speechSynthesis?.cancel();speechDone.current?.();speechDone.current=null;setPaused(false);reset()
    setNotice('Aktivitas dihentikan.');log('Semua aktivitas dihentikan')
  }
  async function speak(text:string,gen:number) {
    const c=configRef.current
    if(!text || gen!==generation.current || voiceMode()==='off')return
    if(voiceMode()==='browser') {
      await browserSpeech(text,gen)
      return
    }
    if(!c?.preferences.tts || !c.fish)return
    state('SPEAKING');log('Mengirim teks ke Fish Audio')
    try {
      const controller=new AbortController()
      const id=uid();request.current={id,controller}
      const r=await api('/audio/synthesize',{...post({text:text.slice(0,3000)}),signal:controller.signal})
      const blob=await r.blob()
      if(gen!==generation.current)return
      request.current=null
      const url=URL.createObjectURL(blob);audioUrl.current=url
      let player=new Audio(url)
      const analysed=await playback.attach(player)
      if(gen!==generation.current)return
      if(!analysed) player=new Audio(url)
      audio.current=player;player.volume=c.preferences.volume
      player.onplay=()=>{if(audio.current===player)playback.active(true)}
      await new Promise<void>((resolve,reject)=>{
        player.onended=()=>resolve()
        player.onerror=()=>reject(new Error('Playback audio gagal.'))
        player.onpause=()=>{if(audio.current===player)playback.active(false);if(gen!==generation.current)resolve()}
        void player.play().catch(reject)
      })
      if(gen===generation.current){audio.current=null;URL.revokeObjectURL(url);audioUrl.current='';setPaused(false)}
    } catch(e) {
      if(gen===generation.current){request.current=null;error('Suara gagal. Jawaban teks tetap tersedia. '+(e as Error).message)}
    } finally {
      if(gen===generation.current){playback.dispose();audio.current=null;if(audioUrl.current){URL.revokeObjectURL(audioUrl.current);audioUrl.current=''}}
    }
  }
  async function browserSpeech(text:string,gen:number) {
    const voices=await readyLocalVoices()
    if(gen!==generation.current)return
    const voice=selectLocalVoice(voices,localStorage.getItem('jarvis-voice-uri')||'')
    if(!voice || typeof SpeechSynthesisUtterance==='undefined') {
      setNotice('Suara lokal belum tersedia. Pilih suara di Settings → Voice.');return
    }
    const content=safeSpeech(text)
    if(!content)return
    state('SPEAKING');log('Memutar suara browser lokal')
    await new Promise<void>(resolve=>{
      const finish=()=>{if(speechDone.current===finish)speechDone.current=null;resolve()}
      speechDone.current=finish
      const utterance=new SpeechSynthesisUtterance(content)
      utterance.voice=voice;utterance.lang=voice.lang
      utterance.volume=configRef.current?.preferences.volume??.8
      utterance.onend=finish
      utterance.onerror=()=>{if(gen===generation.current)setNotice('Suara browser gagal diputar. Periksa pengaturan Voice.');finish()}
      window.speechSynthesis.speak(utterance)
    })
  }
  async function send(text:string) {
    text=text.trim()
    if(!text||request.current||!configRef.current)return
    if(text.toLowerCase().replace(/[.,!]/g,'').trim().match(/^(jarvis )?(stop|stop bicara|berhenti)$/)){stopAll();return}
    if(modeRef.current==='SPEAKING'||modeRef.current==='LISTENING'){stopAll()}
    setNotice('');setInput('');setMicOn(false)
    const gen=++generation.current,id=uid(),controller=new AbortController(),mid=uid()
    request.current={id,controller};reset();state('THINKING')
    setMessages(v=>[...v,{id:uid(),role:'user',text},{id:mid,role:'assistant',text:''}])
    let answer='',failed=false
    function event(e:AgentEvent) {
      if(gen!==generation.current)return
      if(e.type==='text'){
        if(modeRef.current==='EXECUTING_TOOL')state('THINKING')
        answer+=e.text||''
        setMessages(v=>v.map(m=>m.id===mid?{...m,text:answer}:m))
      } else if(e.type==='tool_start'){setActiveTool(e.name||null);state('EXECUTING_TOOL');log('Tool · '+e.name)}
      else if(e.type==='tool_result'){
        setActiveTool(null);state('THINKING')
        log((e.result && typeof e.result==='object' && 'error' in e.result?'Tool gagal · ':'Tool selesai · ')+e.name)
        setMessages(v=>[...v,{id:uid(),role:'assistant',text:'Hasil '+e.name,result:e.result}])
      } else if(e.type==='confirmation'&&e.token){
        setMessages(v=>[...v,{id:uid(),role:'assistant',text:'Konfirmasi tindakan diperlukan.',confirmation:{token:e.token!,name:e.name!,args:e.arguments}}])
      } else if(e.type==='error'){failed=true;error(e.error||'Agent gagal.')}
    }
    try {
      await streamChat(text,session.current,id,controller.signal,event)
      if(gen!==generation.current)return
      request.current=null
      if(!failed)await speak(answer,gen)
      if(gen===generation.current&&!failed&&modeRef.current!=='ERROR'){reset();if(hands.current)void listen()}
    } catch(e) {
      if(gen===generation.current){request.current=null;if(!controller.signal.aborted)error((e as Error).message)}
    }
  }
  async function transcribe(blob:Blob) {
    const gen=generation.current
    setMicOn(false);state('TRANSCRIBING');log('Mengirim audio ke Groq')
    try {
      const data=new FormData();data.append('file',blob,'recording.'+(blob.type.includes('ogg')?'ogg':blob.type.includes('mp4')?'mp4':'webm'))
      const controller=new AbortController(),id=uid();request.current={id,controller}
      const r=await json<{text:string}>('/audio/transcribe',{method:'POST',body:data,signal:controller.signal})
      if(gen!==generation.current)return
      request.current=null
      let text=r.text.trim()
      if(hands.current){
        const wake=(configRef.current?.wake_word||'jarvis').toLowerCase(); const at=text.toLowerCase().indexOf(wake); const match=at>=0 ? [text,text.slice(at+wake.length).replace(/^[\s,.:!-]+/,'')] : null
        if(!match){reset();void listen();return}
        text=match[1].trim()
        if(!text){reset();void listen();return}
      }
      setInput(text);log('Transkripsi selesai');reset()
      if(text)void send(text)
    }catch(e){if(gen===generation.current){request.current=null;hands.current=false;error((e as Error).message)}}
  }
  async function listen() {
    if(listening.current||request.current||modeRef.current==='SPEAKING')return
    if(!configRef.current?.voice_enabled){error('Voice dinonaktifkan di konfigurasi.');hands.current=false;return}
    if(!configRef.current?.groq){error('Groq diperlukan untuk transkripsi. Atur kunci di .env.');hands.current=false;return}
    listening.current=true;setNotice('');reset();state('LISTENING')
    try {
      await recorder.start(localStorage.getItem('jarvis-mic')||'',blob=>{listening.current=false;void transcribe(blob)},()=>{},msg=>{
        listening.current=false;setMicOn(false);hands.current=false;error(msg)
      },setAnalyser)
      if(listening.current){setMicOn(true);log('Microphone aktif')}
    } catch(e){listening.current=false;hands.current=false;setMicOn(false);error((e as Error).message)}
  }
  function micClick() {
    if(listening.current){hands.current=false;recorder.stop();listening.current=false;setMicOn(false);return}
    if(request.current||modeRef.current==='SPEAKING')stopAll()
    hands.current=!!configRef.current?.preferences.hands_free
    void listen()
  }
  async function confirm(m:Message) {
    if(!m.confirmation)return
    const token=m.confirmation.token
    setMessages(v=>v.map(x=>x.id===m.id?{...x,confirmation:undefined,text:'Tindakan sedang diproses.'}:x))
    try {
      const result=await json('/confirm',post({token}))
      setMessages(v=>[...v,{id:uid(),role:'assistant',text:'Tindakan berhasil dijalankan.',result}])
      log('Tindakan dikonfirmasi');void refreshReminders()
    }catch(e){setNotice((e as Error).message);setMessages(v=>[...v,{id:uid(),role:'assistant',text:'Tindakan gagal. '+(e as Error).message}])}
  }
  function localSpeech(text:string) {
    if(!window.speechSynthesis){setNotice('Suara lokal tidak tersedia.');return}
    const voice=window.speechSynthesis.getVoices().find(v=>v.localService && v.lang.toLowerCase().startsWith('id')) || window.speechSynthesis.getVoices().find(v=>v.localService)
    if(!voice){setNotice('Suara lokal belum tersedia di browser.');return}
    stopAll()
    const utterance=new SpeechSynthesisUtterance(safeSpeech(text));utterance.voice=voice
    utterance.volume=configRef.current?.preferences.volume??.8
    utterance.onend=()=>reset()
    utterance.onerror=()=>{reset();setNotice('Playback suara lokal gagal.')}
    state('SPEAKING');setNotice('');window.speechSynthesis.speak(utterance)
  }
  function cancelConfirmation(m:Message) {if(m.confirmation) void json("/confirm/cancel",post({token:m.confirmation.token})).catch(()=>{});setMessages(v=>v.map(x=>x.id===m.id?{...x,confirmation:undefined,text:'Tindakan dibatalkan.'}:x))}
  const busy=mode==='THINKING'||mode==='EXECUTING_TOOL'||mode==='TRANSCRIBING'
  const metrics=[['CPU',system?.cpu],['MEMORY',system?.memory],['BATTERY',system?.battery]] as const
  return <main className="shell">
    <header className="topbar panel">
      <div className="brand">J A R V I S</div><div className="tagline">PERSONAL INTELLIGENCE INTERFACE</div>
      <div className="header-actions"><span className={'status-pill '+(connected?'online':'')}><b/> {connected?'SYSTEM ONLINE':'CONNECTING'}</span>
      <span className="clock">{now.toLocaleTimeString('en-GB',{hour12:false})}</span>
      <button className="icon-btn" title="Settings" aria-label="Settings" disabled={!config} onClick={()=>setSettings(true)}><Icon name="settings"/></button></div>
    </header>
    {config?.preferences.demo&&<div className="demo-banner">DEMO MODE · Hasil contoh ditandai sebagai demo. Nonaktifkan di Settings untuk layanan live.</div>}
    <div className="dashboard">
      <aside className="left-column">
        <section className="panel telemetry"><h2>SYSTEM STATUS</h2><div className="eyebrow">CORE TELEMETRY</div>
          {metrics.map(([label,value])=><div className="metric" key={label}><div><span>{label}</span><strong>{value==null?'N/A':Math.round(value)+'%'}</strong></div><div className="meter"><i style={{width:(value??0)+'%'}}/></div></div>)}
          <div className="metric"><div><span>NETWORK</span><strong>{system?(system.network?'UP':'DOWN'):'N/A'}</strong></div><div className="meter"><i style={{width:system?.network?'100%':'0%'}}/></div></div>
        </section>
        <section className="panel activity"><h2>ACTIVITY</h2><div className="eyebrow">SESSION EVENTS</div>
          <div className="activity-list">{(logs.length?logs:[{text:'Menunggu koneksi',time:'--:--:--'}]).slice(0,8).map((l,i)=><div className="log" key={i}><b/><div>{l.text}<small>{l.time}</small></div></div>)}</div>
        </section>
      </aside>
      <section className="panel core-panel">
        <div className="panel-heading"><h2>NEURAL CORE</h2><div className="eyebrow">LIVE VISUALIZATION &nbsp;/&nbsp; 01</div></div>
        <details className="core-preview"><summary>Core preview</summary>
          <div className="preview-controls">
            {previewStates.map(s=><button key={s} disabled={mode!=='IDLE'} aria-pressed={preview===s} onClick={()=>{previewAudio.stop();setPreviewPlaying(false);setPreview(s)}}>{s}</button>)}
            <button disabled={mode!=='IDLE'} onClick={()=>{previewAudio.stop();setPreviewPlaying(v=>!v)}}>{previewPlaying?'Pause sequence':'Run sequence'}</button>
            <button disabled={mode!=='IDLE'} onClick={()=>{
              if(previewAudio.playing){previewAudio.stop();setPreview('IDLE');return}
              setPreviewPlaying(false);setPreview('SPEAKING')
              void previewAudio.play(()=>setPreview('IDLE')).catch(e=>{setPreview('IDLE');setNotice(e.message)})
            }}>{previewAudio.playing?'Stop test audio':'Play test audio'}</button>
            <button onClick={e=>{previewAudio.stop();setPreviewPlaying(false);setPreview(null);const panel=e.currentTarget.closest("details");if(panel)panel.open=false}}>Close preview</button>
            <label><input type="checkbox" checked={lowEffects} onChange={e=>setLowEffects(e.target.checked)}/> Light effects</label>
            <span>Preview lokal. Test audio berupa noise pelan. Microphone tetap mati.</span>
          </div>
        </details>
        <div className="core-center"><Core state={preview??mode} audioAnalyser={preview!==null?previewAudio.analyser:analyser}
          toolName={preview!==null?'get_weather':activeTool} preview={preview!==null} quality={lowEffects?'low':'full'}/></div>
        <div className="core-footer"><span>CORE LOAD &nbsp;{system?Math.round(system.cpu)+'%':'N/A'}</span><span className="core-state"><b/> {preview!==null?'PREVIEW':labels[mode].toUpperCase()}</span></div>
      </section>
      <aside className="right-column">
        <section className="panel conversation"><h2>ASSISTANT LOG</h2><div className="eyebrow">CURRENT SESSION</div>
          <div className="chat-scroll" aria-live="polite">
            <div className="message"><span className="speaker">JARVIS</span><p>Halo. Apa yang bisa saya bantu hari ini?</p></div>
            {messages.map(m=><div className="message" key={m.id}><span className="speaker">{m.role==='user'?'YOU':'JARVIS'}</span><p>{m.text}</p>
              {m.role==='assistant' && m.text && m.result===undefined && !m.confirmation && m.id!=='' && m.text!=='Halo' && <button className="read-local" onClick={()=>localSpeech(m.text)}><Icon name="volume" size={13}/> Baca lokal</button>}
              {m.result!==undefined&&<details><summary>Detail hasil</summary><pre>{JSON.stringify(m.result,null,2)}</pre></details>}
              {m.confirmation&&<div className="confirm-box"><strong>{m.confirmation.name}</strong><pre>{JSON.stringify(m.confirmation.args,null,2)}</pre><div className="button-row"><button onClick={()=>void confirm(m)}>Konfirmasi</button><button onClick={()=>cancelConfirmation(m)}>Batal</button></div></div>}
            </div>)}<div ref={bottom}/>
          </div>
          {messages.length===0&&<div className="suggestions"><div className="eyebrow">SUGGESTED ACTIONS</div>
            {['Cek cuaca besok','Cek email terbaru'].map(s=><button key={s} disabled={!connected} onClick={()=>void send(s)}>{s}<Icon name="chevron" size={15}/></button>)}
          </div>}
        </section>
        <section className="panel tasks"><h2>ACTIVE TASKS</h2><div className="eyebrow">LOCAL REMINDERS</div>
          {reminders.length?reminders.slice(0,4).map(r=><div className="task" key={r.id}>{r.text}<small>{new Date(r.due).toLocaleString('id-ID')}</small></div>):<div className="empty-tasks"><Icon name="clock" size={17}/> Belum ada pengingat</div>}
          {busy&&<div className="task">Permintaan agent<small>RUNNING</small></div>}
        </section>
      </aside>
    </div>
    <section className="panel voice-panel">
      <div className="voice-top"><div><h2>VOICE INPUT</h2><div className="eyebrow">{micOn?'MICROPHONE ACTIVE':'MICROPHONE STANDBY'}</div></div>
        <button className={'mic-btn '+(micOn?'recording':'')} aria-label={micOn?'Stop listening':'Mulai microphone'} onClick={micClick}><Icon name="mic" size={25}/></button>
        <Wave values={EMPTY_WAVE} active={micOn} analyser={analyser} state={mode}/><span className="voice-state">{micOn?'LISTENING':labels[mode].toUpperCase()}</span>
      </div>
      <form className="composer" onSubmit={e=>{e.preventDefault();void send(input)}}>
        <Icon name="terminal" size={19}/><input aria-label="Pesan untuk Jarvis" placeholder="Ketik instruksi untuk JARVIS..." value={input} onChange={e=>setInput(e.target.value)} maxLength={4000}/>
        <button className="send-btn" disabled={!input.trim()||!connected||busy} type="submit"><Icon name="send" size={16}/> Kirim</button>
        {mode==='SPEAKING'&&audio.current&&<button type="button" onClick={()=>{if(paused){void audio.current?.play();setPaused(false)}else{audio.current?.pause();setPaused(true)}}}>{paused?'Resume':'Pause'}</button>}
        {mode==='ERROR'&&<button type="button" onClick={()=>{reset();setNotice('')}}>Recover</button>}
        <button className="stop-btn" type="button" onClick={stopAll}><Icon name="stop" size={15}/> Stop</button>
      </form>
      {notice&&<div className="notice" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="Tutup pesan">×</button></div>}
      {(micOn||busy||mode==='SPEAKING')&&<div className="privacy-indicator">{micOn?'Audio ditangkap lokal sampai ucapan selesai.':mode==='TRANSCRIBING'?'Audio dikirim ke Groq.':mode==='SPEAKING'?(voiceMode()==='fish'?'Teks dikirim ke Fish Audio.':'Suara diputar melalui perangkat.'):'Permintaan diproses oleh layanan yang diperlukan.'}</div>}
    </section>
    <footer className="page-footer"><span>JARVIS OS &nbsp;/&nbsp; INTERFACE 1.0</span><span><Icon name="shield" size={13}/> LOCAL SESSION</span></footer>
    {settings&&config&&<Settings config={config} onClose={()=>setSettings(false)} onSave={setConfig}/>}
  </main>
}
export default App

