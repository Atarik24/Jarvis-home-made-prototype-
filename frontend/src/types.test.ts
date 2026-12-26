import { describe, it, expect } from 'vitest'
import { transition } from './types'
describe('state transitions',()=>{
 it('follows the voice pipeline',()=>{
  expect(transition('IDLE','LISTENING')).toBe('LISTENING')
  expect(transition('LISTENING','TRANSCRIBING')).toBe('TRANSCRIBING')
  expect(transition('THINKING','EXECUTING_TOOL')).toBe('EXECUTING_TOOL')
 })
 it('rejects invalid transitions',()=>expect(transition('IDLE','EXECUTING_TOOL')).toBe('IDLE'))
})


describe('complete assistant lifecycle',()=>{
 it('returns to idle after playback and error recovery',()=>{
  const path=['IDLE','LISTENING','TRANSCRIBING','THINKING','EXECUTING_TOOL','THINKING','SPEAKING','IDLE','ERROR','IDLE'] as const
  for(let i=1;i<path.length;i++) expect(transition(path[i-1],path[i])).toBe(path[i])
 })
})
