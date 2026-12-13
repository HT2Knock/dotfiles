-- CSV and TSV as a table. Lazy: only a csv or tsv buffer pays for it.
return {
  src = 'https://github.com/hat0uma/csvview.nvim',
  lazy = { ft = { 'csv', 'tsv' } },
  setup = function()
    local csvview = require 'csvview'

    csvview.setup {
      parser = { comments = { '#', '//' } },
      keymaps = {
        textobject_field_inner = { 'if', mode = { 'o', 'x' } },
        textobject_field_outer = { 'af', mode = { 'o', 'x' } },
        jump_next_field_end = { '<Tab>', mode = { 'n', 'v' } },
        jump_prev_field_end = { '<S-Tab>', mode = { 'n', 'v' } },
        jump_next_row = { '<Enter>', mode = { 'n', 'v' } },
        jump_prev_row = { '<S-Enter>', mode = { 'n', 'v' } },
      },
    }

    if vim.tbl_contains({ 'csv', 'tsv' }, vim.bo.filetype) then
      csvview.enable(0)
    end
  end,
}
