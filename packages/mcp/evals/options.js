export function positiveNumber (name, fallback, { max = Infinity } = {}) {
  const raw = process.env[name]
  if (raw === undefined || raw === '') return fallback
  const value = Number(raw)
  if (!Number.isFinite(value) || value <= 0 || value > max) {
    throw new Error(
      `${name} must be a number above 0${
        max === Infinity ? '' : ` and at most ${max}`
      }, got "${raw}"`
    )
  }
  return value
}

export function positiveInteger (name, fallback) {
  const value = positiveNumber(name, fallback)
  if (!Number.isInteger(value)) {
    throw new Error(
      `${name} must be a whole number above 0, got "${process.env[name]}"`
    )
  }
  return value
}

export function listFrom (value) {
  const items = (value ?? '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
  return items.length > 0 ? items : undefined
}

export function selectCases (cases, only) {
  const ids = listFrom(only)
  if (!ids) return cases
  const unknown = ids.filter(id => !cases.some(testCase => testCase.id === id))
  if (unknown.length > 0) {
    throw new Error(
      `EVAL_CASE "${unknown.join(', ')}" matches no case. Cases: ${cases
        .map(testCase => testCase.id)
        .join(', ')}`
    )
  }
  return cases.filter(testCase => ids.includes(testCase.id))
}
