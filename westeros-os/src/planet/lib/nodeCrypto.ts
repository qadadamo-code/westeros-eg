// The few node:crypto calls the PTT service makes, in the browser (@noble/hashes is already a Westeros dependency).
import { Buffer } from 'buffer'
import { scrypt } from '@noble/hashes/scrypt.js'
import { hmac } from '@noble/hashes/hmac.js'
import { sha256 } from '@noble/hashes/sha2.js'
const enc = new TextEncoder()
export function randomBytes(n: number): Buffer { const b = new Uint8Array(n); crypto.getRandomValues(b); return Buffer.from(b) }
export function scryptSync(pw: string, salt: string, len: number): Buffer { return Buffer.from(scrypt(enc.encode(pw), enc.encode(salt), { N: 16384, r: 8, p: 1, dkLen: len })) }
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0 }
export const hmacHex = (key: string, msg: string): string => Buffer.from(hmac(sha256, enc.encode(key), enc.encode(msg))).toString('hex')
export default { randomBytes, scryptSync, timingSafeEqual }
