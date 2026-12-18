-- Debugging. Loaded at startup because the keys and the signs must exist before
-- the first breakpoint. The adapters are external commands; see the doctor task.
return {
  src = 'https://github.com/mfussenegger/nvim-dap',
  deps = {
    'https://github.com/jbyuki/one-small-step-for-vimkind',
    'https://github.com/leoluz/nvim-dap-go',
    'https://github.com/mfussenegger/nvim-dap-python',
    'https://github.com/miroshQa/debugmaster.nvim',
    'https://github.com/andrewferrier/debugprint.nvim',
  },
  setup = function()
    vim.api.nvim_set_hl(0, 'DapBreak', { fg = '#f7768e' })
    vim.api.nvim_set_hl(0, 'DapBreakpointHollow', { fg = '#7aa2f7' })
    vim.api.nvim_set_hl(0, 'DapLogPoint', { fg = '#9ece6a' })
    vim.api.nvim_set_hl(0, 'DapStopped', { fg = '#bb9af7' })

    local icons = {
      Breakpoint = '●',
      BreakpointCondition = '●',
      BreakpointRejected = '◌',
      LogPoint = '◆',
      Stopped = '▶',
    }

    for kind, icon in pairs(icons) do
      local hl = kind == 'Stopped' and 'DapStopped' or 'DapBreak'
      local sign = { text = icon, texthl = hl, numhl = hl }
      if kind == 'Stopped' then
        sign.linehl = 'DapStoppedLine'
      end
      vim.fn.sign_define('Dap' .. kind, sign)
    end

    require('dap-python').setup 'uv'
    require('dap-go').setup()
    require 'adapters.node'

    local dm = require 'debugmaster'
    vim.keymap.set({ 'n', 'v' }, '<leader>m', dm.mode.toggle, { nowait = true, desc = 'Debug master' })
    vim.api.nvim_set_hl(0, 'dCursor', { bg = '#7aa2f7' })
    dm.plugins.osv_integration.enabled = true

    require('debugprint').setup {
      keymaps = {
        normal = {
          plain_below = '<Leader>dp',
          plain_above = '<Leader>dP',
          variable_below = '<Leader>dv',
          variable_above = '<Leader>dV',
          variable_below_alwaysprompt = '',
          variable_above_alwaysprompt = '',
          surround_plain = '<Leader>dsp',
          surround_variable = '<Leader>dsv',
          surround_variable_alwaysprompt = '',
          textobj_below = '<Leader>do',
          textobj_above = '<Leader>dO',
          textobj_surround = '<Leader>dso',
          toggle_comment_debug_prints = '<Leader>dt',
          delete_debug_prints = '<Leader>dd',
        },
        insert = {
          plain = '<C-D>p',
          variable = '<C-D>v',
        },
        visual = {
          plain_below = '<Leader>dp',
          plain_above = '<Leader>dP',
        },
      },
    }
  end,
}
