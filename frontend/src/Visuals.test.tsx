// @vitest-environment jsdom
import { describe,it,expect } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { Wave } from './Visuals'
import { JarvisNeuralCore as Core } from './NeuralCore'
describe('HUD',()=>{
 it('renders accessible core and waveform',()=>{
  const el=document.createElement('div'),root=createRoot(el)
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
  act(()=>root.render(<><Core state="LISTENING"/><Wave values={[.5,-.3]} active/></>))
  expect(el.querySelector('[aria-label="Neural core LISTENING"]')).toBeTruthy()
  expect(el.querySelectorAll('.wave i').length).toBe(96)
  act(()=>root.unmount())
 })
})

