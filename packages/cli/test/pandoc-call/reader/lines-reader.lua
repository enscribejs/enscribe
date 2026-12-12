-- A custom Pandoc reader of my own: each non-empty line of the input becomes a paragraph.
function Reader(input)
  local blocks = {}
  for line in tostring(input):gmatch('[^\n]+') do
    blocks[#blocks + 1] = pandoc.Para({ pandoc.Str(line) })
  end
  return pandoc.Pandoc(blocks)
end
