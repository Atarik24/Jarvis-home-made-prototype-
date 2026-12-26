import asyncio
import json

import httpx

from app import services
from app.speech_text import speech_text


def test_markdown_is_prepared_for_speech():
    text = '# Halo\n1. Buka [kalender](https://example.com).\n- **Sudah siap**\n```py\nprint(1)\n```'
    assert speech_text(text) == 'Halo. Buka kalender. Sudah siap.'


def test_synthesis_uses_clean_text_and_wav(monkeypatch):
    monkeypatch.setenv('FISH_API_KEY', 'test-only')
    async def request(method, url, **kwargs):
        payload = kwargs['json']
        assert payload['text'] == 'Halo. Apa kabar?'
        assert payload['format'] == 'wav' and payload['sample_rate'] == 44100
        assert payload['reference_id'] == 'voice-test'
        assert kwargs['headers']['model'] == 's3-pro-free'
        return httpx.Response(200, content=b'RIFF')
    monkeypatch.setattr(services, 'request', request)
    assert asyncio.run(services.synthesize('**Halo.**\nApa kabar?', {'voice_id':'voice-test','fish_model':'s3-pro-free'})) == b'RIFF'
