---@type vim.lsp.Config
local vite_configs = {
  'vite.config.ts',
  'vite.config.mts',
  'vite.config.cts',
  'vite.config.js',
  'vite.config.mjs',
  'vite.config.cjs',
}

---@param config vim.lsp.ClientConfig
---@return string?
local function find_vp(config)
  local root = config.root_dir
  if not root then
    return nil
  end
  local vp = vim.fs.joinpath(root, 'node_modules', '.bin', 'vp')
  if vim.fn.executable(vp) == 1 then
    return vp
  end
end

return {
  cmd = function(dispatchers, config)
    local vp = find_vp(config)
    if not vp then
      return nil
    end
    return vim.lsp.rpc.start({ vp, 'lint', '--lsp' }, dispatchers, { cwd = config.root_dir })
  end,
  filetypes = { 'javascript', 'javascriptreact', 'svelte', 'typescript', 'typescriptreact' },
  root_markers = vite_configs,
}
