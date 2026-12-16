export const savedFiles = url => [
  [`curl -s -o a.md ${url}`, 'a.md'],
  [`curl -sSLo b.md ${url}`, 'b.md'],
  [`curl -s --output c.md ${url}`, 'c.md'],
  [`curl -s --output=d.md ${url}`, 'd.md'],
  [`curl -sO ${url}`, 'codex.md'],
  [`curl -s --remote-name ${url}`, 'codex.md'],
  [`wget -q ${url}`, 'codex.md'],
  [`wget -q -O e.md ${url}`, 'e.md'],
  [`wget -qOf.md ${url}`, 'f.md'],
  [`wget -q --output-document=g.md ${url}`, 'g.md'],
  [`curl -s ${url} > h.md`, 'h.md'],
  [`curl -s ${url} | tee i.md`, 'i.md']
]
