import { gzip } from 'pako'
const text=new TextEncoder()
export const maybeCompress=(b:Uint8Array)=>{const c=gzip(b);return c.length<b.length*.9?{data:c,compressed:true}:{data:b,compressed:false}}
export async function encrypt(b:Uint8Array,password:string){const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));const raw=await crypto.subtle.importKey('raw',text.encode(password),'PBKDF2',false,['deriveKey']);const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);const sealed=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,b));const out=new Uint8Array(28+sealed.length);out.set(salt);out.set(iv,16);out.set(sealed,28);return out}
