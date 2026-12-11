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

export function selectCases (cases, only) {
  if (!only) return cases
  const selected = cases.filter(testCase => testCase.id === only)
  if (selected.length === 0) {
    throw new Error(
      `EVAL_CASE "${only}" matches no case. Cases: ${cases
        .map(testCase => testCase.id)
        .join(', ')}`
    )
  }
  return selected
}
