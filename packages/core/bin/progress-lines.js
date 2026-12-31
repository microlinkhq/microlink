'use strict'

const LOOK_EVERY_MS = 100

module.exports = ({ write, progress }) => {
  let timer
  let last = ''
  const look = () => {
    const text = progress()
    if (text === last) return
    last = text
    write(text)
  }
  return {
    start () {
      timer = setInterval(look, LOOK_EVERY_MS)
    },
    stop () {
      clearInterval(timer)
    }
  }
}
