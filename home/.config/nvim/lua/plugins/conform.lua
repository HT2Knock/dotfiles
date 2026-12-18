-- Format on save. oxfmt covers every web and data format; prettier stays for
-- Astro only, which oxfmt does not parse.
local disable_filetypes = { c = true, cpp = true }

return {
  src = 'https://github.com/stevearc/conform.nvim',
  setup = function()
    require('conform').setup {
      notify_on_error = true,
      format_on_save = function(bufnr)
        if disable_filetypes[vim.bo[bufnr].filetype] or vim.b[bufnr].dbui_db_key_name then
          return nil
        end
        return {
          timeout_ms = 2500,
          lsp_format = 'fallback',
        }
      end,
      formatters_by_ft = {
        python = { 'ruff_organize_imports', 'ruff_format' },
        javascript = { 'oxfmt' },
        typescript = { 'oxfmt' },
        javascriptreact = { 'oxfmt' },
        typescriptreact = { 'oxfmt' },
        json = { 'oxfmt' },
        jsonc = { 'oxfmt' },
        css = { 'oxfmt' },
        scss = { 'oxfmt' },
        html = { 'oxfmt' },
        markdown = { 'oxfmt', 'rumdl' },
        yaml = { 'oxfmt' },
        astro = { 'prettier' },
        sql = { 'sleek' },
        sh = { 'shfmt' },
      },
      formatters = {
        oxfmt = {
          stdin = false,
          args = { '$FILENAME' },
        },
      },
    }

    vim.keymap.set('n', '<leader>cf', function()
      if vim.b.dbui_db_key_name then
        vim.notify('DBUI buffer: visual-select the SQL, then <leader>cf', vim.log.levels.INFO)
        return
      end
      require('conform').format { async = true, lsp_format = 'fallback' }
    end, { desc = 'Format' })

    vim.keymap.set('v', '<leader>cf', function()
      require('conform').format { async = true, lsp_format = 'fallback' }
    end, { desc = 'Format selection' })

    vim.o.formatexpr = "v:lua.require'conform'.formatexpr()"
  end,
}
