let token = ''
export async function initApi() {
  const r = await fetch('/api/session', {headers:{'X-Jarvis-Client':'1'}})
  if (!r.ok) throw new Error('Backend tidak terhubung.')
  token = (await r.json()).token
  return token
}
export function getToken() { return token }
export async function api(path:string, options:RequestInit = {}) {
  const headers = new Headers(options.headers)
  headers.set('X-Jarvis-Client','1')
  headers.set('X-Jarvis-Token',token)
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type','application/json')
  const r = await fetch('/api'+path,{...options,headers})
  if (!r.ok) {
    let message = 'Permintaan gagal.'
    try { const j=await r.json(); message=j.error || (typeof j.detail==='string'?j.detail:message) } catch {}
    throw new Error(message)
  }
  return r
}
export async function json<T>(path:string, options:RequestInit={}) : Promise<T> { return (await api(path,options)).json() as Promise<T> }
export function post(body:unknown={}):RequestInit { return {method:'POST',body:JSON.stringify(body)} }
export type AgentEvent = {type:string;text?:string;name?:string;result?:unknown;error?:string;token?:string;arguments?:Record<string,string>}
export async function streamChat(text:string, session:string, id:string, signal:AbortSignal, onEvent:(e:AgentEvent)=>void) {
  const r=await api('/chat',{...post({text,session,request_id:id}),signal})
  const reader=r.body!.getReader(), decoder=new TextDecoder()
  let buffer=''
  try {
    while (true) {
      const {value,done}=await reader.read()
      if (done) break
      buffer+=decoder.decode(value,{stream:true})
      let end
      while ((end=buffer.indexOf('\n\n'))>=0) {
        const frame=buffer.slice(0,end); buffer=buffer.slice(end+2)
        if (frame.startsWith('data: ')) onEvent(JSON.parse(frame.slice(6)))
      }
    }
  } finally { reader.releaseLock() }
}

