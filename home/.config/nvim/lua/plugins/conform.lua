-- Format on save. oxfmt covers every web and data format; prettier stays for
-- Astro only, which oxfmt does not parse.
local disable_filetypes = { c = true, cpp = true }
local vite_configs = {
  'vite.config.ts',
  'vite.config.mts',
  'vite.config.cts',
  'vite.config.js',
  'vite.config.mjs',
  'vite.config.cjs',
}

---@param ctx conform.Context
---@return string?
local function vite_plus_root(ctx)
  local root = vim.fs.root(ctx.buf, vite_configs)
  if root and vim.fn.executable(vim.fs.joinpath(root, 'node_modules', '.bin', 'vp')) == 1 then
    return root
  end
end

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
        javascript = { 'vp_fmt', 'oxfmt' },
        typescript = { 'vp_fmt', 'oxfmt' },
        javascriptreact = { 'vp_fmt', 'oxfmt' },
        typescriptreact = { 'vp_fmt', 'oxfmt' },
        json = { 'vp_fmt', 'oxfmt' },
        jsonc = { 'vp_fmt', 'oxfmt' },
        css = { 'vp_fmt', 'oxfmt' },
        scss = { 'vp_fmt', 'oxfmt' },
        html = { 'vp_fmt', 'oxfmt' },
        markdown = { 'vp_fmt', 'oxfmt', 'rumdl' },
        yaml = { 'vp_fmt', 'oxfmt' },
        astro = { 'prettier' },
        sql = { 'sleek' },
        sh = { 'shfmt' },
      },
      formatters = {
        oxfmt = {
          stdin = false,
          args = { '$FILENAME' },
          condition = function(_, ctx)
            return vite_plus_root(ctx) == nil
          end,
        },
        vp_fmt = {
          command = function(_, ctx)
            local root = vite_plus_root(ctx)
            if root then
              return vim.fs.joinpath(root, 'node_modules', '.bin', 'vp')
            end
            return 'vp'
          end,
          args = { 'fmt', '--stdin-filepath', '$FILENAME' },
          stdin = true,
          cwd = function(_, ctx)
            return vite_plus_root(ctx)
          end,
          require_cwd = true,
          condition = function(_, ctx)
            return vite_plus_root(ctx) ~= nil
          end,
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
