export type Mode = 'IDLE'|'LISTENING'|'TRANSCRIBING'|'THINKING'|'EXECUTING_TOOL'|'SPEAKING'|'ERROR'
export type System = {cpu:number; memory:number; battery:number|null; network:boolean}
export type Preferences = {city:string;timezone:string;groq_model:string;fish_model:string;voice_id:string;language:'auto'|'id'|'en';volume:number;tts:boolean;memory:boolean;hands_free:boolean;demo:boolean}
export type Config = {groq:boolean;fish:boolean;voice_enabled:boolean;wake_word:string;gmail:{enabled:boolean;credentials:boolean;connected:boolean};preferences:Preferences}
export type Message = {id:string;role:'user'|'assistant';text:string;confirmation?:{token:string;name:string;args?:Record<string,string>};result?:unknown}
export type Reminder = {id:number;text:string;due:string}
export type Note = {id:number;text:string;created:string}
export const transitions:Record<Mode,Mode[]> = {
 IDLE:['LISTENING','THINKING','SPEAKING','ERROR'],
 LISTENING:['TRANSCRIBING','IDLE','ERROR'],
 TRANSCRIBING:['THINKING','IDLE','ERROR'],
 THINKING:['EXECUTING_TOOL','SPEAKING','IDLE','ERROR'],
 EXECUTING_TOOL:['THINKING','SPEAKING','IDLE','ERROR'],
 SPEAKING:['IDLE','ERROR'], ERROR:['IDLE','LISTENING','THINKING']
}
export function transition(from:Mode,to:Mode):Mode { return from===to || transitions[from].includes(to) ? to : from }

