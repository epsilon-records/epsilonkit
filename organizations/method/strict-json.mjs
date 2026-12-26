// Strict JSON reader for Epsilon Method files. Unlike JSON.parse it rejects
// duplicate keys (compared after unescaping), invalid UTF-8 and oversized or
// deeply nested input, and it returns objects as Maps so a key such as
// "__proto__" is only ever data. Errors carry a code and a position, never
// the offending text.

const MAX_DEPTH = 16
const WHITESPACE = new Set([' ', '\t', '\n', '\r'])
const ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }
const NUMBER_RE = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y

class StrictJsonError extends Error {
  constructor(error) {
    super(error.code)
    this.error = error
  }
}

// `safeKey(key)` says whether a key may appear in an error pointer. Returns
// { value } or { error: { code, pointer, member?, offset? } }.
export function parseStrictJson(input, { maxBytes = Infinity, safeKey = () => false } = {}) {
  let text = input
  if (typeof input !== 'string') {
    if (input.byteLength > maxBytes) {
      return { error: { code: 'E_TOO_LARGE', pointer: '' } }
    }
    try {
      text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(input)
    } catch {
      return { error: { code: 'E_ENCODING', pointer: '' } }
    }
  } else if (Buffer.byteLength(input, 'utf8') > maxBytes) {
    return { error: { code: 'E_TOO_LARGE', pointer: '' } }
  }

  let at = 0
  const path = []
  const pointer = () => {
    let out = ''
    for (const key of path) {
      if (!safeKey(key)) {
        break
      }
      out += `/${key}`
    }
    return out
  }
  const fail = (code, extra = {}) => {
    throw new StrictJsonError({ code, pointer: pointer(), ...extra })
  }
  const syntax = () => fail('E_JSON_SYNTAX', { offset: at })
  const skip = () => {
    while (WHITESPACE.has(text[at])) {
      at += 1
    }
  }

  const readString = () => {
    at += 1
    let out = ''
    for (;;) {
      const char = text[at]
      if (char === undefined || char < ' ') {
        syntax()
      }
      at += 1
      if (char === '"') {
        return out
      }
      if (char !== '\\') {
        out += char
        continue
      }
      const escape = text[at]
      at += 1
      if (escape === 'u') {
        const hex = text.slice(at, at + 4)
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
          syntax()
        }
        out += String.fromCharCode(Number.parseInt(hex, 16))
        at += 4
      } else if (Object.hasOwn(ESCAPES, escape ?? '')) {
        out += ESCAPES[escape]
      } else {
        syntax()
      }
    }
  }

  const readValue = (depth) => {
    if (depth > MAX_DEPTH) {
      fail('E_JSON_DEPTH')
    }
    skip()
    const char = text[at]
    if (char === '{') {
      at += 1
      const out = new Map()
      skip()
      if (text[at] === '}') {
        at += 1
        return out
      }
      for (;;) {
        skip()
        if (text[at] !== '"') {
          syntax()
        }
        const key = readString()
        if (out.has(key)) {
          fail('E_JSON_DUPLICATE_KEY', { member: out.size })
        }
        skip()
        if (text[at] !== ':') {
          syntax()
        }
        at += 1
        path.push(key)
        out.set(key, readValue(depth + 1))
        path.pop()
        skip()
        if (text[at] === ',') {
          at += 1
        } else if (text[at] === '}') {
          at += 1
          return out
        } else {
          syntax()
        }
      }
    }
    if (char === '[') {
      at += 1
      const out = []
      skip()
      if (text[at] === ']') {
        at += 1
        return out
      }
      for (;;) {
        out.push(readValue(depth + 1))
        skip()
        if (text[at] === ',') {
          at += 1
        } else if (text[at] === ']') {
          at += 1
          return out
        } else {
          syntax()
        }
      }
    }
    if (char === '"') {
      return readString()
    }
    for (const [word, value] of [
      ['true', true],
      ['false', false],
      ['null', null]
    ]) {
      if (text.startsWith(word, at)) {
        at += word.length
        return value
      }
    }
    NUMBER_RE.lastIndex = at
    const number = NUMBER_RE.exec(text)
    if (!number) {
      syntax()
    }
    at += number[0].length
    return Number(number[0])
  }

  try {
    const value = readValue(0)
    skip()
    if (at !== text.length) {
      syntax()
    }
    return { value }
  } catch (error) {
    if (error instanceof StrictJsonError) {
      return { error: error.error }
    }
    throw error
  }
}
