-- Lint on read, save, and insert leave. Markdown is skipped because most of it
-- is agent output that gets read, not proofread.
return {
  src = 'https://github.com/mfussenegger/nvim-lint',
  setup = function()
    local lint = require 'lint'

    lint.linters.rumdl.stream = 'stdout'

    lint.linters_by_ft = {
      python = { 'ruff' },
      go = { 'golangcilint' },
      sh = { 'shellcheck' },
      bash = { 'shellcheck' },
      markdown = { 'rumdl' },
    }

    local group = vim.api.nvim_create_augroup('lint', { clear = true })
    vim.api.nvim_create_autocmd({ 'BufEnter', 'BufWritePost', 'InsertLeave' }, {
      group = group,
      callback = function()
        local path = vim.fn.expand '%:p'
        if path:find 'leetcode' or not vim.bo.modifiable or vim.bo.filetype == '' then
          return
        end
        if vim.bo.filetype == 'markdown' then
          return
        end
        lint.try_lint()
      end,
    })

    vim.keymap.set('n', '<leader>cl', function()
      lint.try_lint()
    end, { desc = 'Lint' })
  end,
}
