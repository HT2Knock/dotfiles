-- Prose linting with harper-ls.
--
-- Most Markdown opened here is agent output that gets read, not proofread.
-- harper-ls flags spelling and style on every line, so it stays off by default.
-- Turn it on with <leader>tn when you want a prose review. See
-- lua/config/lsp.lua for the attach gate.
local M = {}

local enabled = false

---@return boolean
function M.enabled()
  return enabled
end

---@param state boolean
function M.set(state)
  enabled = state
  vim.lsp.enable('harper_ls', state)

  if state then
    local notes = require 'config.notes'
    for _, buf in ipairs(vim.api.nvim_list_bufs()) do
      local filetype = vim.bo[buf].filetype
      if vim.api.nvim_buf_is_loaded(buf) and (filetype == 'markdown' or filetype == 'text') and not vim.bo[buf].modified then
        local config = vim.deepcopy(vim.lsp.config['harper_ls'])
        local name = vim.api.nvim_buf_get_name(buf)
        config.root_dir = notes.is_note(name) and notes.dir:gsub('/$', '') or vim.fs.root(buf, config.root_markers)
        vim.lsp.start(config, { bufnr = buf })
      end
    end
  else
    for _, client in ipairs(vim.lsp.get_clients { name = 'harper_ls' }) do
      client:stop(true)
    end
  end
end

function M.toggle()
  M.set(not enabled)
  vim.notify('Prose lint ' .. (enabled and 'on' or 'off'))
end

return M
