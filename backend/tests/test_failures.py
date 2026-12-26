import asyncio
from unittest.mock import patch
import httpx
import pytest
from app import services,tools
from app.services import ServiceError

def test_read_retries_transient(monkeypatch):
    calls=[]
    def handler(request):
        calls.append(request)
        return httpx.Response(503 if len(calls)==1 else 200,json={"ok":True})
    client=httpx.AsyncClient
    monkeypatch.setattr(services.httpx,"AsyncClient",lambda **kw:client(transport=httpx.MockTransport(handler)))
    response=asyncio.run(services.request("GET","https://example.test/data"))
    assert response.json()["ok"] and len(calls)==2

def test_post_does_not_retry_on_timeout(monkeypatch):
    calls=[]
    def handler(request):
        calls.append(request)
        raise httpx.ReadTimeout("timeout",request=request)
    client=httpx.AsyncClient
    monkeypatch.setattr(services.httpx,"AsyncClient",lambda **kw:client(transport=httpx.MockTransport(handler)))
    with pytest.raises(ServiceError,match="waktu habis"):
        asyncio.run(services.request("POST","https://example.test/data"))
    assert len(calls)==1

def test_expired_gmail_token(monkeypatch):
    class BadCredentials:
        valid=False
        expired=True
        refresh_token="test"
        def refresh(self,request): raise ValueError("revoked")
    from google.oauth2.credentials import Credentials
    monkeypatch.setattr(Credentials,"from_authorized_user_file",lambda *args:BadCredentials())
    class Token:
        def exists(self):return True
        def __str__(self):return "token"
    monkeypatch.setattr(services,"gmail_status",lambda:{"enabled":True})
    monkeypatch.setattr(services,"gmail_paths",lambda:(None,Token()))
    with pytest.raises(ServiceError,match="hubungkan kembali"):services.gmail_client()

def test_tool_manifest_has_safety_metadata():
    manifest={x["name"]:x for x in tools.manifest()}
    assert manifest["save_note"]["confirmation_required"]
    assert manifest["get_weather"]["output_schema"]
    assert manifest["get_weather"]["timeout_seconds"]>0


def test_groq_stream_mock(monkeypatch):
    from app import agent
    monkeypatch.setenv("GROQ_API_KEY","test-only")
    def handler(request):
        assert request.url.path.endswith("/chat/completions")
        return httpx.Response(200,text='data: {"choices":[{"delta":{"content":"Halo"}}]}\n\ndata: [DONE]\n\n')
    client=httpx.AsyncClient
    monkeypatch.setattr(agent.httpx,"AsyncClient",lambda **kw:client(transport=httpx.MockTransport(handler)))
    async def run():
        return [x async for x in agent.GroqProvider().stream([{"role":"user","content":"halo"}],[],"test")]
    assert asyncio.run(run())==[{"content":"Halo"}]

def test_audio_endpoints_mock(monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import app
    from unittest.mock import AsyncMock
    monkeypatch.setattr(services,"transcribe",AsyncMock(return_value="Halo"))
    monkeypatch.setattr(services,"synthesize",AsyncMock(return_value=b"mp3"))
    with TestClient(app,base_url="http://127.0.0.1:8000",headers={"X-Jarvis-Client":"1"}) as client:
        client.headers["X-Jarvis-Token"]=client.get("/api/session").json()["token"]
        r=client.post("/api/audio/transcribe",files={"file":("a.webm",bytes.fromhex("1a45dfa3")+b"audio","audio/webm")})
        assert r.json()["text"]=="Halo"
        assert client.post("/api/audio/transcribe",files={"file":("a.webm",b"bad","audio/webm")}).status_code==400
        assert client.post("/api/audio/synthesize",json={"text":"Halo"}).content==b"mp3"
