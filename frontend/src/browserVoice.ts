export type VoiceMode = 'browser'|'fish'|'off'

export function voiceMode():VoiceMode {
  const value=localStorage.getItem('jarvis-voice-mode')
  return value==='fish'||value==='off'?value:'browser'
}

export function localVoices():SpeechSynthesisVoice[] {
  return window.speechSynthesis?.getVoices().filter(v=>v.localService)??[]
}

export async function readyLocalVoices():Promise<SpeechSynthesisVoice[]> {
  const available=localVoices(), synth=window.speechSynthesis
  if(available.length || !synth)return available
  await new Promise<void>(resolve=>{
    const done=()=>{clearTimeout(timer);synth.removeEventListener('voiceschanged',done);resolve()}
    const timer=setTimeout(done,1200)
    synth.addEventListener('voiceschanged',done)
  })
  return localVoices()
}

export function selectLocalVoice(voices:SpeechSynthesisVoice[], uri:string) {
  return voices.find(v=>v.voiceURI===uri)
    ?? voices.find(v=>/^id(?:-|$)/i.test(v.lang))
    ?? voices.find(v=>v.default) ?? voices[0]
}

export function spokenText(text:string) {
  return text.replace(/```[\s\S]*?```/g,' ')
    .replace(/!?\[([^\]]*)\]\([^\n)]*\)/g,'$1')
    .replace(/https?:\/\/\S+/g,'')
    .replace(/^\s*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s*)/gm,'')
    .replace(/[*_`#\[\]]/g,'').trim()
}
