import asyncio
import time
from datetime import datetime
from zoneinfo import ZoneInfo
from pathlib import Path
from urllib.parse import quote
import httpx
import psutil
from .config import setting, local_path
from . import storage
from .speech_text import speech_text

class ServiceError(Exception):
    pass

async def request(method, url, **kwargs):
    # Only retry transient read requests. POSTs may incur charges.
    for attempt in range(2 if method == "GET" else 1):
        try:
            async with httpx.AsyncClient(timeout=20, follow_redirects=False) as client:
                response = await client.request(method, url, **kwargs)
            if response.status_code == 429:
                raise ServiceError("Layanan membatasi permintaan. Coba lagi nanti.")
            if response.status_code in (401, 403):
                raise ServiceError("Akses ditolak. Periksa konfigurasi atau izin layanan.")
            if response.status_code >= 500 and method == "GET" and attempt == 0:
                await asyncio.sleep(.4)
                continue
            if not response.is_success:
                raise ServiceError(f"Layanan mengembalikan HTTP {response.status_code}. Periksa model dan konfigurasi.")
            return response
        except (httpx.TimeoutException, httpx.NetworkError):
            if method == "GET" and attempt == 0:
                await asyncio.sleep(.4)
                continue
            raise ServiceError("Layanan tidak dapat dihubungi atau waktu habis.") from None

CODES = {0:"cerah",1:"cerah berawan",2:"sebagian berawan",3:"mendung",45:"kabut",48:"kabut beku",
         51:"gerimis ringan",53:"gerimis",55:"gerimis lebat",61:"hujan ringan",63:"hujan",65:"hujan lebat",
         71:"salju ringan",73:"salju",75:"salju lebat",80:"hujan lokal ringan",81:"hujan lokal",82:"hujan lokal lebat",
         95:"badai petir",96:"badai petir dengan hujan es",99:"badai petir dengan hujan es lebat"}
cache = {}

async def weather(city, days=3):
    if not city:
        raise ServiceError("Tentukan kota di Settings atau sebutkan kota tujuan.")
    key = (city.casefold(), days)
    if key in cache and time.time()-cache[key][0] < 300:
        return {**cache[key][1], "cached": True}
    try:
        geo = (await request("GET", "https://geocoding-api.open-meteo.com/v1/search",
                             params={"name":city.split(",",1)[0].strip(),"count":10,"language":"id","format":"json"})).json().get("results", [])
        if not geo:
            raise ServiceError("Kota tidak ditemukan.")
        exact=[g for g in geo if g["name"].casefold()==city.split(",",1)[0].strip().casefold()]
        if exact: geo=exact
        return await weather_resolved(city, geo, days, key)
    except ServiceError as exc:
        if key in cache and "dihubungi" in str(exc):
            stamp, data = cache[key]
            return {**data,"cached":True,"stale":True,"retrieved_at":datetime.fromtimestamp(stamp).isoformat()}
        raise

async def weather_resolved(city, geo, days, key):
    original=geo
    if "," in city:
        country=city.split(",",1)[1].strip().casefold()
        geo=[g for g in geo if country in (g.get("country","").casefold(),g.get("country_code","").casefold())]
    if len(geo)!=1:
        return {"needs_city":True,"choices":[{"name":g["name"],"country":g.get("country",""),"region":g.get("admin1","")} for g in (geo or original)],
                "hint":"Tentukan nama kota dan negara yang sesuai."}
    g=geo[0]
    data=(await request("GET","https://api.open-meteo.com/v1/forecast",params={
        "latitude":g["latitude"],"longitude":g["longitude"],"timezone":"auto","forecast_days":days,
        "current":"temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m",
        "daily":"weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max"})).json()
    data["location"] = {"name":g["name"],"country":g.get("country","")}
    data["condition"] = CODES.get(data["current"]["weather_code"],"tidak diketahui")
    data["retrieved_at"]=storage.now()
    cache[key]=(time.time(),data)
    return data

def system_status():
    battery=psutil.sensors_battery()
    net=psutil.net_if_stats()
    return {"cpu":psutil.cpu_percent(interval=None),"memory":psutil.virtual_memory().percent,
            "battery":round(battery.percent,1) if battery else None,
            "network":any(x.isup for x in net.values())}

async def transcribe(data, filename, content_type, language="auto"):
    key=setting("GROQ_API_KEY")
    if not key: raise ServiceError("Groq belum dikonfigurasi.")
    r=await request("POST","https://api.groq.com/openai/v1/audio/transcriptions",
        headers={"Authorization":f"Bearer {key}"},
        data={"model":setting("GROQ_STT_MODEL","whisper-large-v3-turbo"),"response_format":"json", **({"language":language} if language in ("id","en") else {})},
        files={"file":(filename,data,content_type)})
    return r.json()["text"]

async def synthesize(text, prefs, api_key=None):
    key=api_key if api_key is not None else setting("FISH_API_KEY")
    if not key: raise ServiceError("Fish Audio belum dikonfigurasi.")
    text=speech_text(text)
    if not text: raise ServiceError("Tidak ada teks yang dapat dibacakan.")
    payload={"text":text,"format":"wav","sample_rate":44100,"normalize":True}
    voice=prefs.get("voice_id",setting("FISH_VOICE_ID"))
    if voice: payload["reference_id"]=voice
    r=await request("POST","https://api.fish.audio/v1/tts",
        headers={"Authorization":f"Bearer {key}","model":prefs.get("fish_model",setting("FISH_TTS_MODEL","s3-pro"))},
        json=payload)
    return r.content

SCOPES=["https://www.googleapis.com/auth/gmail.readonly"]
def gmail_paths():
    return (local_path("GMAIL_CREDENTIALS_PATH","secrets/google_credentials.json"),
            local_path("GMAIL_TOKEN_PATH","secrets/google_token.json"))

def gmail_status():
    credentials, token=gmail_paths()
    return {"enabled":setting("GMAIL_ENABLED","false").lower()=="true","credentials":credentials.exists(),"connected":token.exists()}

def gmail_client():
    from google.oauth2.credentials import Credentials
    from google.auth.transport.requests import Request
    from googleapiclient.discovery import build
    if not gmail_status()["enabled"]: raise ServiceError("Gmail belum diaktifkan di .env.")
    _, token=gmail_paths()
    if not token.exists(): raise ServiceError("Gmail belum terhubung. Buka Settings untuk menghubungkan akun Google.")
    try:
        creds=Credentials.from_authorized_user_file(str(token),SCOPES)
        if not creds.valid and creds.expired and creds.refresh_token:
            creds.refresh(Request())
            token.write_text(creds.to_json(),encoding="utf-8")
        if not creds.valid: raise ValueError()
        return build("gmail","v1",credentials=creds,cache_discovery=False)
    except Exception:
        raise ServiceError("Token Gmail tidak valid. Putuskan dan hubungkan kembali.") from None

def gmail_connect():
    from google_auth_oauthlib.flow import InstalledAppFlow
    if not gmail_status()["enabled"]: raise ServiceError("Aktifkan GMAIL_ENABLED di .env terlebih dahulu.")
    credentials,token=gmail_paths()
    if not credentials.exists(): raise ServiceError("File OAuth desktop belum tersedia di folder secrets.")
    try:
        flow=InstalledAppFlow.from_client_secrets_file(str(credentials),SCOPES)
        creds=flow.run_local_server(host="127.0.0.1",port=0,open_browser=True,timeout_seconds=120)
        token.parent.mkdir(parents=True,exist_ok=True)
        token.write_text(creds.to_json(),encoding="utf-8")
    except Exception:
        raise ServiceError("Otorisasi Google gagal atau dibatalkan.") from None
    return {"connected":True}

def email_list(query="", limit=5):
    try:
        client=gmail_client()
        ids=[]
        page=None
        for _ in range(3):
            params={"userId":"me","q":query,"maxResults":min(limit-len(ids),20)}
            if page: params["pageToken"]=page
            response=client.users().messages().list(**params).execute()
            ids.extend(response.get("messages",[]))
            page=response.get("nextPageToken")
            if not page or len(ids)>=limit: break
        ids=ids[:limit]
        result=[]
        for item in ids:
            msg=client.users().messages().get(userId="me",id=item["id"],format="metadata",
                 metadataHeaders=["From","Subject","Date"]).execute()
            headers={h["name"].lower():h["value"] for h in msg.get("payload",{}).get("headers",[])}
            result.append({"id":msg["id"],"from":headers.get("from",""),"subject":headers.get("subject",""),
                           "date":headers.get("date",""),"snippet":msg.get("snippet","")[:500],
                           "url":"https://mail.google.com/mail/u/0/#all/"+quote(msg["id"])})
        return result
    except ServiceError: raise
    except Exception: raise ServiceError("Gagal membaca Gmail. Periksa koneksi dan izin akun.") from None

def email_read(id):
    import base64
    try:
        msg=gmail_client().users().messages().get(userId="me",id=id,format="full").execute()
        def extract(part):
            if part.get("mimeType")=="text/plain" and part.get("body",{}).get("data"):
                b=part["body"]["data"]
                return base64.urlsafe_b64decode(b+"="*(-len(b)%4)).decode("utf-8","replace")
            return "\n".join(extract(p) for p in part.get("parts",[]))
        return {"id":id,"text":extract(msg.get("payload",{}))[:6000]}
    except ServiceError: raise
    except Exception: raise ServiceError("Email tidak dapat dibaca.") from None

