---@type vim.lsp.Config
return {
  cmd = { 'harper-ls', '--stdio' },
  filetypes = { 'markdown', 'text' },
  root_markers = { '.git' },
}
