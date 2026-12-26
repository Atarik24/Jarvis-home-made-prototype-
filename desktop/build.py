"""Build the Windows app and per-user installer. Run with the project virtualenv."""
import argparse
import math
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import zipfile
import zlib

ROOT=Path(__file__).resolve().parents[1]
BUILD=ROOT/'build'/'desktop'


def icon(path):
    size=256
    wave=[(70,128),(89,128),(98,110),(108,147),(119,91),(131,159),(142,113),(151,136),(163,128),(186,128)]
    def distance(x,y,a,b):
        dx,dy=b[0]-a[0],b[1]-a[1]
        t=max(0,min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy)))
        return math.hypot(x-a[0]-t*dx,y-a[1]-t*dy)
    raw=bytearray()
    for y in range(size):
        raw.append(0)
        for x in range(size):
            r=math.hypot(x-128,y-128)
            if r>124: color=(0,0,0,0)
            elif abs(r-112)<2 or abs(r-94)<1 or abs(r-76)<1: color=(45,192,219,255)
            elif min(distance(x,y,a,b) for a,b in zip(wave,wave[1:]))<3: color=(126,239,255,255)
            else: color=(10,35,49,255)
            raw.extend(color)
    def chunk(kind,data):
        return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data)&0xffffffff)
    png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',size,size,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(raw,9))+chunk(b'IEND',b'')
    path.write_bytes(struct.pack('<HHH',0,1,1)+struct.pack('<BBBBHHII',0,0,0,0,1,32,len(png),22)+png)


def run(command, log=None):
    if log:
        with log.open('w',encoding='utf-8') as out:
            result=subprocess.run(command,cwd=ROOT,stdout=out,stderr=subprocess.STDOUT)
        if result.returncode:
            print(log.read_text(encoding='utf-8',errors='replace')[-6000:],flush=True)
            raise SystemExit(result.returncode)
    else:
        subprocess.run(command,cwd=ROOT,check=True)


def publish(source, target):
    for attempt in range(12):
        try:
            shutil.copyfile(source,target)
            return
        except PermissionError:
            if attempt==11: raise
            time.sleep(1)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--output',type=Path,default=ROOT/'release')
    parser.add_argument('--package-only',action='store_true')
    args=parser.parse_args()
    if sys.platform!='win32': raise SystemExit('Build harus dijalankan di Windows.')
    BUILD.mkdir(parents=True,exist_ok=True)
    output=args.output.resolve();output.mkdir(parents=True,exist_ok=True)
    csc=Path(r'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe')
    if not csc.exists(): raise SystemExit('.NET Framework C# compiler tidak ditemukan.')
    ico=BUILD/'jarvis.ico';icon(ico)
    if not args.package_only:
        print('Membangun frontend…',flush=True)
        run(['npm.cmd','run','build','--prefix','frontend'])
        print('Mengemas aplikasi Windows…',flush=True)
        run([sys.executable,'-m','PyInstaller','--noconfirm','--onedir','--windowed',
         '--name','JARVIS','--icon',str(ico),'--paths','backend',
         '--distpath',str(BUILD/'dist'),'--workpath',str(BUILD/'work'),'--specpath',str(BUILD),
         '--add-data',str(ROOT/'frontend'/'dist')+';frontend/dist',
         '--collect-all','webview','--collect-data','tzdata','--collect-data','googleapiclient',
         '--hidden-import','webview.platforms.edgechromium','--hidden-import','webview.platforms.winforms',
             '--hidden-import','clr','--collect-submodules','uvicorn',str(ROOT/'desktop'/'launcher.py')],BUILD/'pyinstaller.log')
    app=BUILD/'dist'/'JARVIS'
    if not (app/'JARVIS.exe').exists(): raise SystemExit('Executable hasil build tidak ditemukan.')
    package=Path(tempfile.mkdtemp(prefix='package-',dir=BUILD))
    refs=['/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll',
          '/reference:System.IO.Compression.dll','/reference:Microsoft.CSharp.dll']
    uninstall=package/'Uninstall-JARVIS.exe'
    source=str(ROOT/'desktop'/'Installer.cs')
    run([str(csc),'/nologo','/target:winexe','/optimize+','/define:UNINSTALLER','/out:'+str(uninstall),'/win32icon:'+str(ico),*refs,source])
    payload=package/'payload.zip'
    print('Membuat paket instalasi…',flush=True)
    with zipfile.ZipFile(payload,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as archive:
        for file in sorted(app.rglob('*')):
            if file.is_file(): archive.write(file,file.relative_to(app).as_posix())
        archive.write(uninstall,uninstall.name)
    installer=package/'JARVIS-Setup.exe'
    run([str(csc),'/nologo','/target:winexe','/optimize+','/out:'+str(installer),
         '/win32icon:'+str(ico),'/resource:'+str(payload)+',JarvisPayload',*refs,source])
    portable=package/'JARVIS-Portable.zip'
    with zipfile.ZipFile(portable,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as archive:
        for file in sorted(app.rglob('*')):
            if file.is_file(): archive.write(file,'JARVIS/'+file.relative_to(app).as_posix())
    publish(installer,output/installer.name)
    publish(portable,output/portable.name)
    print('Installer dan portable tersedia di',output,flush=True)


if __name__=='__main__': main()
