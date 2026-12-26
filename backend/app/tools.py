import asyncio
import json
import os
import subprocess
from datetime import datetime
from zoneinfo import ZoneInfo
from typing import Any
from pydantic import BaseModel, Field, ConfigDict
from . import services, storage
from .services import ServiceError

class Args(BaseModel):
    model_config=ConfigDict(extra="forbid")
class Empty(Args): pass
class Weather(Args):
    city: str=Field(default="",max_length=100)
class Forecast(Weather):
    days: int=Field(default=3,ge=1,le=7)
class Search(Args):
    query: str=Field(default="",max_length=300)
    limit: int=Field(default=5,ge=1,le=20)
class Email(Args):
    id: str=Field(pattern=r"^[a-fA-F0-9]{1,64}$")
class Note(Args):
    text: str=Field(min_length=1,max_length=1000)
class Reminder(Note):
    due: str=Field(max_length=50,description="ISO 8601 datetime with timezone offset")
class App(Args):
    app: str=Field(pattern=r"^(calculator|notepad)$")
class Find(Args):
    query: str=Field(default="",max_length=100)

REGISTRY={
 "get_current_datetime":(Empty,"Waktu saat ini",False),
 "get_weather":(Weather,"Cuaca saat ini dan hari ini di kota",False),
 "get_weather_forecast":(Forecast,"Prakiraan cuaca beberapa hari di kota",False),
 "list_unread_emails":(Search,"Daftar email belum dibaca",False),
 "list_recent_emails":(Search,"Daftar email terbaru",False),
 "search_emails":(Search,"Cari email dengan sintaks pencarian Gmail",False),
 "read_email":(Email,"Baca email tertentu berdasarkan ID",False),
 "get_system_status":(Empty,"Status CPU RAM jaringan",False),
 "get_battery_status":(Empty,"Status baterai",False),
 "get_saved_notes":(Find,"Cari catatan lokal",False),
 "save_note":(Note,"Simpan catatan lokal setelah konfirmasi",True),
 "list_reminders":(Empty,"Daftar pengingat lokal",False),
 "create_reminder":(Reminder,"Buat pengingat lokal setelah konfirmasi",True),
 "open_allowed_app":(App,"Buka kalkulator atau notepad setelah konfirmasi",True),
}

def schemas():
    return [{"type":"function","function":{"name":name,"description":desc,
              "parameters":model.model_json_schema()}} for name,(model,desc,_) in REGISTRY.items()]

def validate(name,args):
    if name not in REGISTRY: raise ServiceError("Tool tidak dikenal.")
    try: return REGISTRY[name][0].model_validate(args).model_dump()
    except Exception: raise ServiceError("Parameter tool tidak valid.") from None

async def execute(name,args,prefs,confirmed=False):
    args=validate(name,args)
    if REGISTRY[name][2] and not confirmed:
        raise ServiceError("Tindakan memerlukan konfirmasi pengguna.")
    if name=="get_current_datetime":
        return {"datetime":datetime.now(ZoneInfo(prefs.get("timezone","Asia/Jakarta"))).isoformat()}
    if name in ("get_weather","get_weather_forecast"):
        return await services.weather(args["city"] or prefs.get("city",""),args.get("days",1))
    if name in ("list_unread_emails","list_recent_emails","search_emails"):
        query=args["query"]
        if name=="list_unread_emails": query=("is:unread "+query).strip()
        return await asyncio.to_thread(services.email_list,query,args["limit"])
    if name=="read_email": return await asyncio.to_thread(services.email_read,args["id"])
    if name in ("get_system_status","get_battery_status"):
        status=await asyncio.to_thread(services.system_status)
        return status if name=="get_system_status" else {"battery":status["battery"]}
    if name=="get_saved_notes":
        return [r for r in storage.records("notes") if args["query"].casefold() in r["text"].casefold()]
    if name=="list_reminders": return storage.records("reminders")
    if name=="save_note":
        return {"id":storage.write_record("notes",args["text"])}
    if name=="create_reminder":
        try:
            due=datetime.fromisoformat(args["due"].replace("Z","+00:00"))
            if due.tzinfo is None: raise ValueError()
        except ValueError: raise ServiceError("Waktu pengingat harus ISO 8601 dengan zona waktu.") from None
        return {"id":storage.write_record("reminders",args["text"],due.isoformat())}
    if name=="open_allowed_app":
        if os.name!="nt": raise ServiceError("Aplikasi hanya tersedia di Windows.")
        exe={"calculator":"calc.exe","notepad":"notepad.exe"}[args["app"]]
        try: subprocess.Popen([os.path.join(os.environ["SystemRoot"],"System32",exe)],shell=False)
        except OSError: raise ServiceError("Aplikasi tidak dapat dibuka.") from None
        return {"opened":args["app"]}
    raise ServiceError("Tool tidak dikenal.")


LIST_OUTPUTS={"list_unread_emails","list_recent_emails","search_emails","get_saved_notes","list_reminders"}

def manifest():
    from pydantic import TypeAdapter
    return [{"name":name,"description":desc,"input_schema":model.model_json_schema(),
             "output_schema":TypeAdapter(list[dict[str,Any]] if name in LIST_OUTPUTS else dict[str,Any]).json_schema(),
             "timeout_seconds":20,"risk":"consequential" if confirm else "read",
             "confirmation_required":confirm}
            for name,(model,desc,confirm) in REGISTRY.items()]

async def invoke(name,args,prefs,confirmed=False):
    from pydantic import TypeAdapter
    value=await asyncio.wait_for(execute(name,args,prefs,confirmed),20)
    schema=list[dict[str,Any]] if name in LIST_OUTPUTS else dict[str,Any]
    try: return TypeAdapter(schema).validate_python(value)
    except Exception: raise ServiceError("Hasil tool tidak sesuai schema.") from None
