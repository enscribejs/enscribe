-- A reader of my own: it warns twenty times with a two-line message whose second line alternates,
-- then fails. It starts no process and reads no file.
function Reader(input)
  for i = 1, 20 do
    pandoc.log.warn('first line\nsecond ' .. (i % 2 == 0 and 'A' or 'B'))
  end
  error('the reader stops here')
end
