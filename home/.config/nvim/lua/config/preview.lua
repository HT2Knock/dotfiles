local M = {}

---@return nil
function M.open()
  if vim.bo.filetype ~= 'markdown' then
    vim.notify('Markdown preview needs a Markdown buffer', vim.log.levels.WARN)
    return
  end

  local script = vim.fn.stdpath 'config' .. '/bin/markdown-preview.sh'
  local file = vim.fn.expand '%:p'
  local lines = vim.api.nvim_buf_get_lines(0, 0, -1, false)
  vim.notify 'Rendering Markdown preview...'
  vim.system({ script, file, '--stdin' }, { text = true, stdin = lines }, function(result)
    vim.schedule(function()
      if result.code ~= 0 then
        local message = vim.trim(result.stderr ~= '' and result.stderr or result.stdout)
        vim.notify(message ~= '' and message or 'Markdown preview failed', vim.log.levels.ERROR)
        return
      end
      local path = vim.trim(result.stdout)
      if path == '' then
        vim.notify('Markdown preview produced no output file', vim.log.levels.ERROR)
        return
      end
      vim.ui.open(path)
    end)
  end)
end

return M
