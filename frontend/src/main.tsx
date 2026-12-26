import { createRoot } from 'react-dom/client'
import App from './App'
import { useState } from 'react'
import { Playground } from './Playground'
import './style.css'

function Root() {
  const [local,setLocal]=useState(false)
  if(local)return <><div className="pg-return"><button onClick={()=>setLocal(false)}>← Halaman awal</button></div><App/></>
  return <Playground openLocal={()=>setLocal(true)}/>
}
createRoot(document.getElementById('root')!).render(<Root/>)

