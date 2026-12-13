---@type vim.lsp.Config
return {
  cmd = { 'gopls' },
  filetypes = { 'go', 'gomod', 'gowork', 'gotmpl' },
  root_markers = { 'go.work', 'go.mod', '.git' },
  settings = {
    gopls = {
      directoryFilters = { '-node_modules', '-.git', '-.github', '-bin', '-build' },
      gofumpt = true,
      usePlaceholders = true,
      staticcheck = true,

      analyses = {
        fieldalignment = true,
        shadow = true,
        unusedwrite = true,
        useany = true,
        nilness = true,
        unusedparams = true,
      },

      hints = {
        assignVariableTypes = true,
        compositeLiteralFields = true,
        compositeLiteralTypes = true,
        constantValues = true,
        functionTypeParameters = true,
        parameterNames = true,
        rangeVariableTypes = true,
      },
    },
  },
}
