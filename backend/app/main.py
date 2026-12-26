import asyncio
import json
import re
import secrets
import uuid
from datetime import datetime
from zoneinfo import ZoneInfo
from pathlib import Path
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect, HTTPException, UploadFile, File, Depends
from fastapi.responses import JSONResponse, StreamingResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ConfigDict, field_validator
from . import agent, services, storage, tools, playground
from .config import ROOT, setting, configured
from .services import ServiceError

app=FastAPI(title="JARVIS",docs_url=None,redoc_url=None,openapi_url=None)
TOKEN=secrets.token_urlsafe(32)
ORIGINS={"http://127.0.0.1:5173","http://localhost:5173","http://127.0.0.1:8000","http://localhost:8000"}
HOSTS={"127.0.0.1:5173","localhost:5173","127.0.0.1:8000","localhost:8000"}
jobs={}

@app.middleware("http")
async def guard(request,call_next):
    public=playground.public_origin()
    from urllib.parse import urlsplit
    allowed_hosts=HOSTS | ({urlsplit(public).netloc} if public else set())
    allowed_origins=ORIGINS | ({public} if public else set())
    if request.headers.get("host","") not in allowed_hosts:
        return JSONResponse({"error":"Host tidak diizinkan."},403)
    origin=request.headers.get("origin")
    if origin and origin not in allowed_origins:
        return JSONResponse({"error":"Origin tidak diizinkan."},403)
    if playground.public_only() and request.url.path.startswith('/api/') and not (
        request.url.path in {'/api/session','/api/health','/api/try/info','/api/try/chat','/api/try/voice'}):
        return JSONResponse({'error':'Fitur lokal tidak tersedia di playground publik.'},403)
    if request.url.path.startswith('/api/try/') and int(request.headers.get('content-length','0') or '0')>80000:
        return JSONResponse({'error':'Permintaan terlalu besar.'},413)
    if request.url.path=="/api/audio/transcribe" and int(request.headers.get("content-length","0") or "0")>12_000_000:
        return JSONResponse({"error":"Audio terlalu besar."},413)
    if request.url.path.startswith("/api/"):
        if request.headers.get("x-jarvis-client")!="1":
            return JSONResponse({"error":"Client tidak diizinkan."},403)
        if request.url.path!="/api/session" and not secrets.compare_digest(request.headers.get("x-jarvis-token",""),TOKEN):
            return JSONResponse({"error":"Sesi tidak valid. Muat ulang halaman."},403)
    response=await call_next(request)
    response.headers["X-Content-Type-Options"]="nosniff"
    response.headers["Referrer-Policy"]="no-referrer"
    response.headers["Cache-Control"]="no-store"
    return response

@app.exception_handler(ServiceError)
async def service_error(request,exc):
    return JSONResponse({"error":str(exc)},400)

@app.exception_handler(Exception)
async def unexpected(request,exc):
    return JSONResponse({"error":"Terjadi kesalahan lokal. Periksa konfigurasi dan coba lagi."},500)

def prefs():
    return {"city":setting("DEFAULT_CITY"),"timezone":setting("DEFAULT_TIMEZONE","Asia/Jakarta"),
        "groq_model":setting("GROQ_CHAT_MODEL","llama-3.3-70b-versatile"),
        "fish_model":setting("FISH_TTS_MODEL","s3-pro"),"voice_id":setting("FISH_VOICE_ID"),
        "language":"auto","volume":0.8,"tts":configured("FISH_API_KEY"),"memory":False,"hands_free":False,
        "demo":not configured("GROQ_API_KEY"),**storage.preferences()}

class Preferences(BaseModel):
    model_config=ConfigDict(extra="forbid")
    city:str=Field(default="",max_length=100)
    timezone:str=Field(default="Asia/Jakarta",max_length=80)
    groq_model:str=Field(default="llama-3.3-70b-versatile",pattern=r"^[a-zA-Z0-9_./:-]{1,100}$")
    fish_model:str=Field(default="s3-pro",pattern=r"^[a-zA-Z0-9_.-]{1,50}$")
    voice_id:str=Field(default="",pattern=r"^[a-zA-Z0-9_-]{0,100}$")
    language:str=Field(default="auto",pattern=r"^(auto|id|en)$")
    volume:float=Field(default=.8,ge=0,le=1)
    tts:bool=False
    memory:bool=False
    hands_free:bool=False
    demo:bool=False
    @field_validator("timezone")
    @classmethod
    def valid_zone(cls,v):
        try: ZoneInfo(v)
        except Exception: raise ValueError("Timezone tidak valid")
        return v

@app.get("/api/session")
async def session(): return {"token":TOKEN}

@app.get("/api/health")
async def health(): return {"status":"online"}

@app.get('/api/try/info')
async def try_info():
    return {'local_dashboard':not playground.public_only(), 'model':playground.MODEL}

@app.post('/api/try/chat')
async def try_chat(body:playground.Chat, request:Request):
    key=playground.credential(request,'x-groq-key','gsk_')
    playground.take_request(request.client.host if request.client else 'unknown')
    async def events():
        try:
            async with playground._slots, asyncio.timeout(65):
                async for event in playground.chat_events(body,key):
                    yield 'data: '+json.dumps(event,ensure_ascii=False)+'\n\n'
        except (ServiceError,TimeoutError) as exc:
            message=str(exc) if isinstance(exc,ServiceError) else 'Waktu permintaan habis.'
            yield 'data: '+json.dumps({'type':'error','error':message})+'\n\n'
        except Exception:
            yield 'data: '+json.dumps({'type':'error','error':'Permintaan gagal diproses.'})+'\n\n'
    return StreamingResponse(events(),media_type='text/event-stream',headers={'X-Accel-Buffering':'no'})

@app.post('/api/try/voice')
async def try_voice(body:playground.Voice, request:Request):
    key=playground.credential(request,'x-fish-key','sk-fish-')
    playground.take_request(request.client.host if request.client else 'unknown')
    async with playground._slots:
        audio=await services.synthesize(body.text,{'fish_model':'s3-pro-free','voice_id':body.voice_id},api_key=key)
    return Response(audio,media_type='audio/wav')

@app.get("/api/config/status")
async def config_status():
    return {"groq":configured("GROQ_API_KEY"),"fish":configured("FISH_API_KEY"),
            "gmail":services.gmail_status(),"voice_enabled":setting("VOICE_ENABLED","true").lower()=="true","wake_word":setting("WAKE_WORD","jarvis"),"preferences":prefs()}

@app.put("/api/preferences")
async def update_preferences(body:Preferences):
    storage.set_preferences(body.model_dump())
    return prefs()

@app.get("/api/tools")
async def tool_manifest(): return tools.manifest()

@app.get("/api/system/status")
async def system(): return services.system_status()

@app.get("/api/weather")
async def weather(city:str="",days:int=3):
    if not 1<=days<=7 or len(city)>100: raise ServiceError("Parameter cuaca tidak valid.")
    return await services.weather(city or prefs()["city"],days)

class Chat(BaseModel):
    text:str=Field(min_length=1,max_length=4000)
    session:str=Field(pattern=r"^[a-zA-Z0-9-]{1,80}$")
    request_id:str=Field(pattern=r"^[a-zA-Z0-9-]{1,80}$")

@app.post("/api/chat")
async def chat(body:Chat):
    if body.request_id in jobs or len(jobs)>=3: raise ServiceError("Permintaan sedang berjalan.")
    queue=asyncio.Queue()
    p=prefs()
    async def produce():
        try:
            stream=agent.demo(body.text) if p["demo"] else agent.run_agent(body.text,body.session,p)
            async for event in stream: await queue.put(event)
        except asyncio.CancelledError:
            await queue.put({"type":"cancelled"})
        except Exception as exc:
            await queue.put({"type":"error","error":str(exc) if isinstance(exc,ServiceError) else "Agent gagal memproses permintaan."})
        finally:
            await queue.put(None)
    task=asyncio.create_task(produce())
    jobs[body.request_id]=task
    async def events():
        try:
            while True:
                event=await queue.get()
                if event is None: break
                yield "data: "+json.dumps(event,ensure_ascii=False)+"\n\n"
        finally:
            task.cancel()
            jobs.pop(body.request_id,None)
    return StreamingResponse(events(),media_type="text/event-stream",headers={"X-Accel-Buffering":"no"})

@app.post("/api/cancel/{id}")
async def cancel(id:str):
    task=jobs.get(id)
    if task: task.cancel()
    return {"cancelled":bool(task)}

class Confirmation(BaseModel):
    token:str=Field(max_length=100)
@app.post("/api/confirm/cancel")
async def cancel_confirmation(body:Confirmation):
    return {"cancelled":bool(agent.pending.pop(body.token,None))}

@app.post("/api/confirm")
async def confirm(body:Confirmation):
    return await agent.confirm(body.token,prefs())

@app.post("/api/audio/transcribe")
async def transcribe(file:UploadFile=File(...)):
    allowed={"audio/webm","audio/ogg","audio/wav","audio/wave","audio/mp4","audio/mpeg"}
    ct=(file.content_type or "").split(";")[0]
    if ct not in allowed: raise ServiceError("Format audio tidak didukung.")
    data=await file.read(10_000_001)
    if not data or len(data)>10_000_000: raise ServiceError("Audio kosong atau terlalu besar.")
    signatures={"audio/webm":data.startswith(bytes.fromhex("1a45dfa3")),"audio/ogg":data.startswith(b"OggS"),
        "audio/wav":data.startswith(b"RIFF"),"audio/wave":data.startswith(b"RIFF"),
        "audio/mp4":data[4:8]==b"ftyp","audio/mpeg":data.startswith(b"ID3") or (len(data)>1 and data[0]==255 and data[1]&224==224)}
    if not signatures.get(ct): raise ServiceError("Audio rusak atau format tidak sesuai.")
    ext={"audio/webm":"webm","audio/ogg":"ogg","audio/wav":"wav","audio/wave":"wav","audio/mp4":"mp4","audio/mpeg":"mp3"}[ct]
    return {"text":await services.transcribe(data,"recording."+ext,ct,prefs()["language"])}

class Speech(BaseModel):
    text:str=Field(min_length=1,max_length=3000)
@app.post("/api/audio/synthesize")
async def speech(body:Speech):
    return Response(await services.synthesize(body.text,prefs()),media_type="audio/wav")

@app.get("/api/gmail/status")
async def gmail_status(): return services.gmail_status()
@app.post("/api/gmail/connect")
async def gmail_connect(): return await asyncio.to_thread(services.gmail_connect)
@app.post("/api/gmail/disconnect")
async def gmail_disconnect():
    _,token=services.gmail_paths()
    token.unlink(missing_ok=True)
    return {"connected":False}

@app.get("/api/notes")
async def notes(): return storage.records("notes")
class NewNote(BaseModel):
    text:str=Field(min_length=1,max_length=1000)
    confirmed:bool=False

@app.post("/api/notes")
async def create_note(body:NewNote):
    if not body.confirmed: raise ServiceError("Konfirmasi diperlukan.")
    result=await tools.invoke("save_note",{"text":body.text},prefs(),confirmed=True)
    storage.audit("save_note")
    return result

@app.get("/api/reminders")
async def reminders(): return storage.records("reminders")

class Delete(BaseModel):
    confirmed:bool=False
@app.delete("/api/notes/{id}")
async def delete_note(id:int,body:Delete):
    if not body.confirmed: raise ServiceError("Konfirmasi diperlukan.")
    with storage.connection() as con: con.execute("DELETE FROM notes WHERE id=?",(id,))
    return {"ok":True}
@app.post("/api/history/clear")
async def clear_history(body:Delete):
    if not body.confirmed: raise ServiceError("Konfirmasi diperlukan.")
    storage.clear_history()
    agent.sessions.clear()
    return {"ok":True}
@app.get("/api/export")
async def export():
    return {"notes":storage.records("notes"),"reminders":storage.records("reminders"),
            "preferences":storage.preferences(),"actions":storage.records("actions"),"history":storage.recent_history()}

class TestService(BaseModel):
    service:str=Field(pattern=r"^(groq|fish)$")
@app.post("/api/test-connection")
async def test_connection(body:TestService):
    if body.service=="groq":
        key=setting("GROQ_API_KEY")
        if not key: raise ServiceError("Groq belum dikonfigurasi.")
        r=await services.request("GET","https://api.groq.com/openai/v1/models",headers={"Authorization":"Bearer "+key})
        ids=[m["id"] for m in r.json().get("data",[])]
        return {"connected":True,"model_available":prefs()["groq_model"] in ids}
    # Fish connectivity check does not synthesize or spend TTS credits.
    key=setting("FISH_API_KEY")
    if not key: raise ServiceError("Fish Audio belum dikonfigurasi.")
    await services.request("GET","https://api.fish.audio/model",headers={"Authorization":"Bearer "+key})
    return {"connected":True}

@app.websocket("/ws/events")
async def events(ws:WebSocket):
    if playground.public_only():
        await ws.close(code=1008)
        return
    origin=ws.headers.get("origin","")
    protocols=ws.scope.get("subprotocols",[])
    if origin not in ORIGINS or ws.headers.get("host","") not in HOSTS or TOKEN not in protocols:
        await ws.close(code=1008)
        return
    await ws.accept(subprotocol=TOKEN)
    try:
        notified=set()
        while True:
            for reminder in storage.records("reminders"):
                due=datetime.fromisoformat(reminder["due"])
                seconds=(datetime.now(ZoneInfo("UTC"))-due).total_seconds()
                if 0<=seconds<60 and reminder["id"] not in notified:
                    notified.add(reminder["id"])
                    await ws.send_json({"type":"reminder","reminder":reminder})
            await ws.send_json({"type":"telemetry","system":services.system_status(),"time":storage.now()})
            await asyncio.sleep(5)
    except (WebSocketDisconnect,RuntimeError,asyncio.CancelledError):
        pass

if (ROOT/"frontend"/"dist").exists():
    app.mount("/",StaticFiles(directory=ROOT/"frontend"/"dist",html=True),name="dashboard")

