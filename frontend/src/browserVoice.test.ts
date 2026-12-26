import { describe, expect, it } from 'vitest'
import { selectLocalVoice, spokenText } from './browserVoice'

const voice=(voiceURI:string,lang:string,def=false)=>({voiceURI,lang,default:def,localService:true,name:voiceURI} as SpeechSynthesisVoice)
describe('browser voice',()=>{
  it('prefers the saved voice, then Indonesian',()=>{
    const voices=[voice('english','en-US',true),voice('indonesia','id-ID')]
    expect(selectLocalVoice(voices,'english')?.voiceURI).toBe('english')
    expect(selectLocalVoice(voices,'')?.voiceURI).toBe('indonesia')
    expect(selectLocalVoice([],'')).toBeUndefined()
  })
  it('removes formatting and links from spoken text',()=>{
    expect(spokenText('**Halo** [kalender](https://example.com)')).toBe('Halo kalender')
  })
})
