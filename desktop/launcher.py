"""Windows desktop entry point. The API listens only on an ephemeral loopback port."""
import ctypes
import logging
import os
from pathlib import Path
import socket
import sys
import threading
import time
import traceback

if not getattr(sys, 'frozen', False):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))

from app.main import app, HOSTS, ORIGINS
from app.config import DATA_ROOT
import uvicorn


def start_server():
    sock=socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.bind(('127.0.0.1', 0))
    sock.listen(128)
    port=sock.getsockname()[1]
    host=f'127.0.0.1:{port}'
    HOSTS.add(host)
    ORIGINS.add('http://'+host)
    server=uvicorn.Server(uvicorn.Config(app, log_config=None, access_log=False, loop='asyncio'))
    thread=threading.Thread(target=server.run, kwargs={'sockets':[sock]}, daemon=True)
    thread.start()
    deadline=time.monotonic()+20
    while not server.started and thread.is_alive() and time.monotonic()<deadline:
        time.sleep(.05)
    if not server.started:
        server.should_exit=True
        sock.close()
        raise RuntimeError('Server lokal gagal dimulai.')
    return server, thread, 'http://'+host


def main():
    DATA_ROOT.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(filename=str(DATA_ROOT / 'desktop.log'), level=logging.INFO,
                        format='%(asctime)s %(levelname)s %(message)s')
    server=None
    try:
        server, thread, url=start_server()
        if '--self-test' in sys.argv:
            import httpx
            with httpx.Client(timeout=8) as client:
                assert client.get(url+'/').status_code==200
                token=client.get(url+'/api/session',headers={'X-Jarvis-Client':'1'}).json()['token']
                headers={'X-Jarvis-Client':'1','X-Jarvis-Token':token}
                assert client.get(url+'/api/health',headers=headers).status_code==200
                assert client.get(url+'/api/try/info',headers=headers).status_code==200
                assert client.get(url+'/api/try/info',headers={'X-Jarvis-Client':'1'}).status_code==403
            return
        import webview
        testing='--webview-test' in sys.argv
        window=webview.create_window('JARVIS · Personal Intelligence', url, width=1280, height=820,
                                     min_size=(760, 560), background_color='#07121b', hidden=testing)
        if testing:
            result=[]
            def check_window():
                try:
                    if not window.events.loaded.wait(25): raise RuntimeError('WebView load timeout')
                    result.append(bool(window.evaluate_js("!!document.querySelector('.pg-shell')")))
                except Exception:
                    logging.exception('WebView test failed');result.append(False)
                finally:
                    window.destroy()
            webview.start(check_window, gui='edgechromium', private_mode=True, debug=False)
            if not result or not result[0]: raise RuntimeError('Halaman WebView gagal dimuat.')
        else:
            webview.start(gui='edgechromium', private_mode=True, debug=False)
    except Exception:
        logging.error('Desktop startup failed\n%s', traceback.format_exc())
        if '--self-test' in sys.argv or '--webview-test' in sys.argv:
            raise SystemExit(1)
        ctypes.windll.user32.MessageBoxW(None, 'JARVIS gagal dibuka. Periksa Microsoft Edge WebView2 Runtime dan log di folder LocalAppData\\JARVIS.', 'JARVIS', 0x10)
    finally:
        if server:
            server.should_exit=True
            thread.join(timeout=5)


if __name__=='__main__':
    main()
