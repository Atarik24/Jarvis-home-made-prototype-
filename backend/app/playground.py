"""Isolated, stateless playground for visitor-supplied credentials."""
import asyncio
import json
import re
import time
from collections import OrderedDict, deque
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field
from . import agent, tools
from .config import setting
from .services import ServiceError

SAFE_TOOLS = {'get_current_datetime', 'get_weather', 'get_weather_forecast'}
MODEL = 'openai/gpt-oss-20b'
_windows = OrderedDict()
_slots = asyncio.Semaphore(4)


def public_origin():
    value = setting('JARVIS_PUBLIC_ORIGIN').rstrip('/')
    if not value:
        return ''
    parsed = urlsplit(value)
    if parsed.scheme != 'https' or not parsed.netloc or parsed.path or parsed.query or parsed.fragment or parsed.username:
        raise ValueError('JARVIS_PUBLIC_ORIGIN harus berupa origin HTTPS.')
    return value


def public_only():
    return bool(public_origin()) or setting('JARVIS_PLAYGROUND_ONLY', 'false').lower() == 'true'


def take_request(client):
    now=time.monotonic()
    window=_windows.pop(client, deque())
    while window and now-window[0]>60:
        window.popleft()
    if len(window)>=30:
        _windows[client]=window
        raise ServiceError('Batas percobaan tercapai. Tunggu satu menit.')
    window.append(now)
    _windows[client]=window
    while len(_windows)>1024:
        _windows.popitem(last=False)


def credential(request, header, prefix):
    key=request.headers.get(header, '')
    if not re.fullmatch(re.escape(prefix)+r'[A-Za-z0-9_-]{16,200}', key):
        raise ServiceError('API key tidak valid atau belum diisi.')
    return key


class Turn(BaseModel):
    model_config=ConfigDict(extra='forbid')
    role: str=Field(pattern=r'^(user|assistant)$')
    text: str=Field(min_length=1,max_length=4000)


class Chat(BaseModel):
    model_config=ConfigDict(extra='forbid')
    text: str=Field(min_length=1,max_length=4000)
    history: list[Turn]=Field(default_factory=list,max_length=12)


class Voice(BaseModel):
    model_config=ConfigDict(extra='forbid')
    text: str=Field(min_length=1,max_length=3000)
    voice_id: str=Field(default='',pattern=r'^[A-Za-z0-9_-]{0,100}$')


async def chat_events(body, key):
    schemas=[s for s in tools.schemas() if s['function']['name'] in SAFE_TOOLS]
    messages=[{'role':'system','content':agent.SYSTEM}]
    messages.extend({'role':t.role,'content':t.text} for t in body.history)
    messages.append({'role':'user','content':body.text})
    provider=agent.GroqProvider(api_key=key)
    calls_used=0
    for _ in range(4):
        calls={}
        content=''
        async for delta in provider.stream(messages,schemas,MODEL):
            if delta.get('content'):
                content+=delta['content']
                yield {'type':'text','text':delta['content']}
            for part in delta.get('tool_calls',[]):
                item=calls.setdefault(part['index'],{'id':'','type':'function','function':{'name':'','arguments':''}})
                if part.get('id'): item['id']=part['id']
                function=part.get('function',{})
                item['function']['name']+=function.get('name','')
                item['function']['arguments']+=function.get('arguments','')
        if not calls:
            if not content:
                raise ServiceError('Model tidak menghasilkan jawaban. Coba lagi.')
            yield {'type':'done'}
            return
        calls_used+=len(calls)
        if calls_used>4: raise ServiceError('Batas tool tercapai.')
        messages.append({'role':'assistant','content':content or None,'tool_calls':list(calls.values())})
        for call in calls.values():
            name=call['function']['name']
            if name not in SAFE_TOOLS: raise ServiceError('Tool tidak tersedia di halaman percobaan.')
            yield {'type':'tool_start','name':name}
            try:
                args=tools.validate(name,json.loads(call['function']['arguments']))
                result=await tools.invoke(name,args,{'timezone':'Asia/Jakarta'})
            except (ServiceError,ValueError,TimeoutError):
                result={'error':'Tool gagal atau parameter tidak valid.'}
            messages.append({'role':'tool','tool_call_id':call['id'],'content':json.dumps(result,ensure_ascii=False)})
    raise ServiceError('Batas langkah tercapai.')
