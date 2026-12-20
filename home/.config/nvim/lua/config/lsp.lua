-- Native LSP. Each server has a file in lsp/ that owns its command, filetypes,
-- and settings. The servers come from mise, not from Mason.
vim.lsp.codelens.enable(true)

vim.lsp.enable {
  'lua_ls',
  'gopls',
  'tsgo',
  'oxlint',
  'svelte',
  'eslint',
  'tailwindcss',
  'cssls',
  'html',
  'jsonls',
  'yamlls',
  'bashls',
  'ruff',
  'ty',
  'taplo',
}

-- harper_ls stays off until config.prose turns it on.
vim.lsp.enable('harper_ls', false)

vim.diagnostic.config {
  signs = {
    text = {
      [vim.diagnostic.severity.ERROR] = '󰅚 ',
      [vim.diagnostic.severity.WARN] = '󰀪 ',
      [vim.diagnostic.severity.INFO] = '󰋽 ',
      [vim.diagnostic.severity.HINT] = '󰌶 ',
    },
  },
}

vim.api.nvim_create_autocmd('LspAttach', {
  group = vim.api.nvim_create_augroup('lsp-attach', { clear = true }),
  callback = function(event)
    local client = vim.lsp.get_client_by_id(event.data.client_id)

    -- harper-ls is a prose linter. Keep it on the personal notes only.
    if client and client.name == 'harper_ls' and not require('config.notes').is_note(vim.api.nvim_buf_get_name(event.buf)) then
      client:stop(true)
      return
    end

    if client and client:supports_method('textDocument/documentHighlight', event.buf) then
      local highlight_group = vim.api.nvim_create_augroup('lsp-highlight', { clear = false })

      vim.api.nvim_create_autocmd({ 'CursorHold', 'CursorHoldI' }, {
        buffer = event.buf,
        group = highlight_group,
        callback = vim.lsp.buf.document_highlight,
      })

      vim.api.nvim_create_autocmd({ 'CursorMoved', 'CursorMovedI' }, {
        buffer = event.buf,
        group = highlight_group,
        callback = vim.lsp.buf.clear_references,
      })

      vim.api.nvim_create_autocmd('LspDetach', {
        group = vim.api.nvim_create_augroup('lsp-detach', { clear = true }),
        callback = function(detach_event)
          vim.lsp.buf.clear_references()
          vim.api.nvim_clear_autocmds {
            group = 'lsp-highlight',
            buffer = detach_event.buf,
          }
        end,
      })
    end
  end,
})
