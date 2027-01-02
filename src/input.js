// Compare decimal values, ignoring insignificant zeros and exponent notation.
function decimal(text) {
  const [coefficient, exponent = '0'] = text.toLowerCase().split('e')
  const [whole, fraction = ''] = coefficient.replace(/^-/, '').split('.')
  const digits = (whole + fraction).replace(/^0+/, '')
  if (!digits) return '0'
  let end = digits.length
  while (digits[end-1] === '0') end--
  const power = Number(exponent) - fraction.length + digits.length - end
  return digits.slice(0,end) + 'e' + power
}

// Keep incomplete or lossy edits as strings. A number field cannot preview them.
export function numberEdit(text) {
  if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(text)) return text
  const value = Number(text)
  if (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value))) return text
  return decimal(text) === decimal(String(value)) ? value : text
}

// JSON.parse validates the grammar but silently overwrites duplicate keys and rounds numbers.
// Inspect the original tokens before any consumer can display or reserialize the result.
export function parseInput(text) {
  if (typeof text !== 'string') throw new Error('invalid')
  const parsed = JSON.parse(text)
  const objects = []
  const tokens = /"(?:[^"\\]|\\.)*"|[{}]|-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?/g
  for (const match of text.matchAll(tokens)) {
    const token = match[0]
    if (token === '{') objects.push(new Set())
    else if (token === '}') objects.pop()
    else if (token[0] === '"') {
      let next = match.index + token.length
      while (/\s/.test(text[next])) next++
      if (text[next] !== ':') continue
      const key = JSON.parse(token), keys = objects.at(-1)
      if (keys.has(key)) throw new Error('duplicateKey')
      keys.add(key)
    } else if (typeof numberEdit(token) !== 'number') throw new Error('lossyNumber')
  }
  return parsed
}
