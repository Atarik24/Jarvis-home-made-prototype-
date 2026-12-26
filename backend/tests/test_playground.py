import asyncio
from fastapi.testclient import TestClient
from app import agent, playground, services
from app.main import app


def client_with_token():
    client=TestClient(app,base_url='http://127.0.0.1:8000',headers={'X-Jarvis-Client':'1'})
    client.headers['X-Jarvis-Token']=client.get('/api/session').json()['token']
    return client


def test_playground_uses_only_visitor_key_and_safe_tools(monkeypatch):
    seen={}
    class Provider:
        def __init__(self,api_key): seen['key']=api_key
        async def stream(self,messages,schemas,model):
            seen['tools']={s['function']['name'] for s in schemas}
            yield {'content':'Halo!'}
    monkeypatch.setattr(agent,'GroqProvider',Provider)
    monkeypatch.setenv('GROQ_API_KEY','server-secret')
    with client_with_token() as client:
        r=client.post('/api/try/chat',headers={'X-Groq-Key':'gsk_'+'a'*20},json={'text':'Halo'})
        assert r.status_code==200 and 'Halo!' in r.text
        assert seen['key']=='gsk_'+'a'*20
        assert seen['tools']==playground.SAFE_TOOLS
        assert client.post('/api/try/chat',json={'text':'Halo'}).status_code==400


def test_playground_voice_uses_visitor_key(monkeypatch):
    seen={}
    async def synth(text,prefs,api_key=None):
        seen.update(key=api_key,prefs=prefs)
        return b'RIFF'
    monkeypatch.setattr(services,'synthesize',synth)
    with client_with_token() as client:
        r=client.post('/api/try/voice',headers={'X-Fish-Key':'sk-fish-'+'b'*20},json={'text':'Halo'})
        assert r.content==b'RIFF' and seen['key']=='sk-fish-'+'b'*20
        assert seen['prefs']['fish_model']=='s3-pro-free'


def test_public_mode_blocks_local_data(monkeypatch):
    monkeypatch.setenv('JARVIS_PLAYGROUND_ONLY','true')
    with client_with_token() as client:
        assert not client.get('/api/try/info').json()['local_dashboard']
        assert client.get('/api/notes').status_code==403
        assert client.get('/api/export').status_code==403
        assert client.post('/api/chat',json={}).status_code==403
