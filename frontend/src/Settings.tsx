import { useEffect, useState } from 'react'
import { api, json, post } from './api'
import type { Config, Preferences, Note } from './types'
import { Icon } from './Visuals'
import { localVoices, voiceMode } from './browserVoice'
import type { VoiceMode } from './browserVoice'
const tabs=['General','Voice','AI Models','Email','Weather','Privacy','Diagnostics'] as const
export function Settings({config,onClose,onSave}:{config:Config;onClose:()=>void;onSave:(c:Config)=>void}) {
  const [p,setP]=useState(config.preferences),[tab,setTab]=useState<typeof tabs[number]>('General')
  const [notice,setNotice]=useState(''),[busy,setBusy]=useState(false)
  const [devices,setDevices]=useState<MediaDeviceInfo[]>([])
  const [device,setDevice]=useState(localStorage.getItem('jarvis-mic')||'')
  const [mode,setMode]=useState<VoiceMode>(voiceMode)
  const [voiceUri,setVoiceUri]=useState(localStorage.getItem('jarvis-voice-uri')||'')
  const [voices,setVoices]=useState<SpeechSynthesisVoice[]>(localVoices)
  const [gmail,setGmail]=useState(config.gmail)
  const [notes,setNotes]=useState<Note[]>([])
  useEffect(()=>{if(tab==='Privacy') void json<Note[]>('/notes').then(setNotes).catch(e=>setNotice(e.message))},[tab])
  useEffect(()=>{navigator.mediaDevices?.enumerateDevices().then(d=>setDevices(d.filter(x=>x.kind==='audioinput'))).catch(()=>{})},[])
  useEffect(()=>{
    const update=()=>setVoices(localVoices())
    window.speechSynthesis?.addEventListener('voiceschanged',update);update()
    return()=>{window.speechSynthesis?.removeEventListener('voiceschanged',update);window.speechSynthesis?.cancel()}
  },[])
  useEffect(()=>{const f=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose()};window.addEventListener('keydown',f);return()=>window.removeEventListener('keydown',f)},[onClose])
  function change<K extends keyof Preferences>(key:K,value:Preferences[K]) {setP(prev=>({...prev,[key]:value}))}
  async function run(fn:()=>Promise<void>) {setBusy(true);setNotice('');try{await fn()}catch(e){setNotice((e as Error).message)}finally{setBusy(false)}}
  async function save() {
    const saved={...p,tts:mode==='fish'}
    await json('/preferences',{method:'PUT',body:JSON.stringify(saved)})
    localStorage.setItem('jarvis-mic',device)
    localStorage.setItem('jarvis-voice-mode',mode)
    localStorage.setItem('jarvis-voice-uri',voiceUri)
    onSave({...config,preferences:saved,gmail});onClose()
  }
  async function test(service:'groq'|'fish') {
    const r=await json<{connected:boolean;model_available?:boolean}>('/test-connection',post({service}))
    setNotice(r.model_available===false?'Terhubung. Model Groq tidak tersedia.':'Koneksi '+service+' berhasil.')
  }
  function toggle(key:'tts'|'memory'|'hands_free'|'demo',label:string) {
    return <label className="toggle"><span>{label}</span><input type="checkbox" checked={p[key]} onChange={e=>{
      if(key==='hands_free' && e.target.checked && !window.confirm('Hands-free mengirim potongan suara yang terdeteksi ke Groq untuk mencari kata Jarvis. Aktifkan?')) return
      change(key,e.target.checked)
    }}/></label>
  }
  return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
    <section className="settings-modal" role="dialog" aria-modal="true" aria-label="Settings">
      <header><div><div className="eyebrow">SYSTEM CONFIGURATION</div><h2>Settings</h2></div><button className="icon-btn" onClick={onClose} aria-label="Tutup settings"><Icon name="close"/></button></header>
      <div className="settings-body"><nav>{tabs.map(t=><button key={t} className={tab===t?'selected':''} onClick={()=>{setTab(t);setNotice('')}}>{t}</button>)}</nav>
      <div className="settings-content">
        <h3>{tab}</h3>
        {tab==='General'&&<><label>Bahasa transkripsi<select value={p.language} onChange={e=>change('language',e.target.value as Preferences['language'])}><option value="auto">Otomatis</option><option value="id">Indonesia</option><option value="en">English</option></select></label>{toggle('demo','Mode demo (data contoh)')}<p>Bahasa jawaban mengikuti bahasa percakapan.</p></>}
        {tab==='Voice'&&<><label>Input microphone<select value={device} onChange={e=>setDevice(e.target.value)}><option value="">Default perangkat</option>{devices.filter(d=>d.deviceId).map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||'Microphone '+(i+1)}</option>)}</select></label>
          <label>Output suara<select value={mode} onChange={e=>setMode(e.target.value as VoiceMode)}><option value="browser">Browser lokal · cepat</option><option value="fish">Fish Audio · cloud</option><option value="off">Teks saja</option></select></label>
          {mode==='browser'&&<><label>Suara browser<select value={voiceUri} onChange={e=>setVoiceUri(e.target.value)}><option value="">Otomatis</option>{voices.map(v=><option key={v.voiceURI} value={v.voiceURI}>{v.name} · {v.lang}</option>)}</select></label>
            {!voices.length&&<p>Browser belum menyediakan suara lokal. Coba browser desktop atau pilih Fish Audio.</p>}
            <button type="button" disabled={!voices.length || typeof SpeechSynthesisUtterance==='undefined'} onClick={()=>{
              const voice=voices.find(v=>v.voiceURI===voiceUri)??voices.find(v=>/^id(?:-|$)/i.test(v.lang))??voices.find(v=>v.default)??voices[0]
              if(!voice)return
              window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance('Halo, saya JARVIS. Saya siap membantu.')
              u.voice=voice;u.lang=voice.lang;u.volume=p.volume;window.speechSynthesis.speak(u)
            }}>Coba suara</button></>}
          {toggle('hands_free','Hands-free dengan wake word')}
          <p>Hands-free mengirim ucapan yang terdeteksi ke Groq untuk mencari “Jarvis”. Mikrofon berhenti saat JARVIS berbicara. Pilih mikrofon setelah memberi izin di dashboard.</p>
          <label>Volume · {Math.round(p.volume*100)}%<input type="range" min="0" max="1" step=".05" value={p.volume} onChange={e=>change('volume',+e.target.value)}/></label></>}
        {tab==='AI Models'&&<><label>Groq chat model<input value={p.groq_model} onChange={e=>change('groq_model',e.target.value)}/></label>
          <label>Fish TTS model<input value={p.fish_model} onChange={e=>change('fish_model',e.target.value)}/></label>
          <label>Fish voice ID<input value={p.voice_id} onChange={e=>change('voice_id',e.target.value)}/></label>
          <p>Kunci API dibaca dari file .env lokal. Voice ID memilih suara, model TTS memilih mesin sintesis.</p>
          <div className="button-row"><button disabled={busy} onClick={()=>void run(()=>test('groq'))}>Test Groq</button><button disabled={busy} onClick={()=>void run(()=>test('fish'))}>Test Fish</button></div></>}
        {tab==='Email'&&<><p>Gmail · {gmail.connected?'Connected':'Disconnected'}</p><p>Aktifkan GMAIL_ENABLED dan siapkan OAuth desktop di folder secrets. Ringkasan email terkait dikirim ke Groq.</p>
          <div className="button-row"><button disabled={busy||!gmail.enabled||!gmail.credentials} onClick={()=>void run(async()=>{await json('/gmail/connect',post());setGmail({...gmail,connected:true});setNotice('Gmail terhubung.')})}>Connect Gmail</button>
          <button disabled={busy||!gmail.connected} onClick={()=>{if(window.confirm('Hapus token Gmail lokal?'))void run(async()=>{await json('/gmail/disconnect',post());setGmail({...gmail,connected:false});setNotice('Token lokal dihapus.')})}}>Disconnect</button></div></>}
        {tab==='Weather'&&<><label>Kota default<input placeholder="Contoh Jakarta,ID" value={p.city} onChange={e=>change('city',e.target.value)}/></label><label>Timezone<input value={p.timezone} onChange={e=>change('timezone',e.target.value)}/></label><p>Prakiraan memakai timezone lokasi dari Open-Meteo.</p></>}
        {tab==='Privacy'&&<>{toggle('memory','Simpan riwayat percakapan lokal')}{<p>Riwayat yang tersimpan tetap ada saat memori dimatikan.</p>}
          <div className="button-row"><button onClick={()=>void run(async()=>{const r=await api('/export');const url=URL.createObjectURL(await r.blob());const a=document.createElement('a');a.href=url;a.download='jarvis-data.json';a.click();URL.revokeObjectURL(url)})}>Export data</button>
          <button onClick={()=>{if(window.confirm('Hapus seluruh riwayat percakapan lokal?'))void run(async()=>{await json('/history/clear',post({confirmed:true}));setNotice('Riwayat dihapus.')})}}>Hapus riwayat</button></div></>}
        {tab==='Privacy'&&<div className="note-list"><h4>Catatan lokal</h4>{notes.length?notes.map(n=><div className="note-row" key={n.id}><span>{n.text}</span><button onClick={()=>{if(window.confirm('Hapus catatan ini?'))void run(async()=>{await json('/notes/'+n.id,{method:'DELETE',body:JSON.stringify({confirmed:true})});setNotes(v=>v.filter(x=>x.id!==n.id));setNotice('Catatan dihapus.')})}}>Hapus</button></div>):<p>Belum ada catatan.</p>}</div>}
        {tab==='Diagnostics'&&<><p>Groq · {config.groq?'Configured':'Disconnected'}</p><p>Fish Audio · {config.fish?'Configured':'Disconnected'}</p><p>Gmail · {gmail.connected?'Connected':'Disconnected'}</p><button disabled={busy} onClick={()=>void run(async()=>{await json('/health');setNotice('Backend online.')})}>Check backend</button></>}
        {notice&&<p className="notice" role="status">{notice}</p>}
      </div></div>
      <footer><button onClick={onClose}>Batal</button><button className="primary" disabled={busy} onClick={()=>void run(save)}>Simpan pengaturan</button></footer>
    </section>
  </div>
}

