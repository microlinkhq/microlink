const TRACE_LENGTH = 400

export const traceStep = ({ tool, input, result, isError }) => ({
  tool,
  input: JSON.stringify(input ?? {}).slice(0, TRACE_LENGTH),
  result: result.slice(0, TRACE_LENGTH),
  isError
})
