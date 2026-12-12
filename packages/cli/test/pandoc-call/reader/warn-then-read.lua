-- A reader of my own: it warns twenty times with a two-line message whose second line alternates,
-- then reads each non-empty line of the input as a paragraph. It starts no process and reads no file.
function Reader(input)
  for i = 1, 20 do
    pandoc.log.warn('first line\nsecond ' .. (i % 2 == 0 and 'A' or 'B'))
  end
  local blocks = {}
  for line in tostring(input):gmatch('[^\n]+') do
    blocks[#blocks + 1] = pandoc.Para({ pandoc.Str(line) })
  end
  return pandoc.Pandoc(blocks)
end
