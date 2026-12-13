return {
  src = 'https://github.com/nvim-lualine/lualine.nvim',
  deps = { 'https://github.com/nvim-mini/mini.icons' },
  setup = function()
    local theme = require 'lualine.themes.tokyonight'
    theme.normal.c.bg = '#1a1b26'

    local function linters()
      local running = require('lint').get_running()
      if #running == 0 then
        return ''
      end
      return '󱉶 ' .. table.concat(running, ', ')
    end

    local function formatters()
      local running = require('conform').list_formatters_to_run()
      if not running or #running == 0 then
        return ''
      end
      local names = {}
      for _, item in ipairs(running) do
        table.insert(names, item.name)
      end
      return '  ' .. table.concat(names, ', ')
    end

    require('lualine').setup {
      options = {
        theme = theme,
        disabled_filetypes = { 'NvimTree', 'neo-tree', 'fzf' },
      },
      sections = {
        lualine_b = { 'branch' },
        lualine_c = { 'diff', 'diagnostics' },
        lualine_x = { 'lsp_status', formatters, linters },
      },
      tabline = {
        lualine_c = {
          {
            'filename',
            icon = '󱇧',
            file_status = true,
            path = 3,
            color = { fg = '#7aa2f7', gui = 'bold' },
            padding = 3,
          },
        },
        lualine_z = { 'tabs' },
      },
      extensions = { 'quickfix' },
    }
  end,
}
