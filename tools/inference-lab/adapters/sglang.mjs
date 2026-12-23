// A local SGLang server for the optional Mac lane (see SGLANG_MAC.md): loopback only, text only,
// one model, no tools. The key, if the server was started with one, is the inference key from
// SGLANG_API_KEY; the admin key is never read here.
import { UnsupportedSetting, chatBody } from '../lib/parse.mjs'

export const AUTH_ENV = 'SGLANG_API_KEY'
const LOOPBACK = /^http:\/\/(?:127\.0\.0\.1|\[::1\]):([0-9]{2,5})\/v1\/chat\/completions$/
const MAPPABLE = ['temperature', 'max_tokens', 'top_p', 'seed']

export function buildBody(model, messages, schema) {
  const port = typeof model.endpoint === 'string' && Number(LOOPBACK.exec(model.endpoint)?.[1])
  if (!(port > 0 && port <= 65535)) throw new UnsupportedSetting(`${model.label}: the SGLang endpoint must be http://127.0.0.1:<port>/v1/chat/completions or the [::1] form, with a valid port`)
  return chatBody({ model, messages, schema, accepts: MAPPABLE.filter((k) => model.capabilities.decoding.includes(k)) })
}

export function headers(env) {
  const key = env[AUTH_ENV]
  return typeof key === 'string' && key !== '' ? { 'content-type': 'application/json', authorization: `Bearer ${key}` } : { 'content-type': 'application/json' }
}
