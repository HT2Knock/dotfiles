return {
  src = 'https://github.com/lewis6991/gitsigns.nvim',
  setup = function()
    local gitsigns = require 'gitsigns'

    gitsigns.setup {
      current_line_blame = true,
      signs = {
        delete = { text = '✖' },
        topdelete = { text = '▔' },
      },
    }

    ---@param direction 'next' | 'prev'
    local function nav_hunk(direction)
      if vim.wo.diff then
        return
      end
      vim.schedule(function()
        gitsigns.nav_hunk(direction)
      end)
    end

    vim.keymap.set('n', ']c', function()
      nav_hunk 'next'
    end, { desc = 'Jump to next git change' })
    vim.keymap.set('n', '[c', function()
      nav_hunk 'prev'
    end, { desc = 'Jump to previous git change' })

    local maps = {
      { '<leader>hp', gitsigns.preview_hunk, 'Preview hunk' },
      { '<leader>hs', gitsigns.stage_hunk, 'Stage hunk' },
      { '<leader>hr', gitsigns.reset_hunk, 'Reset hunk' },
      { '<leader>hS', gitsigns.stage_buffer, 'Stage buffer' },
      { '<leader>hu', gitsigns.undo_stage_hunk, 'Undo stage hunk' },
      { '<leader>hR', gitsigns.reset_buffer, 'Reset buffer' },
      { '<leader>hb', gitsigns.blame_line, 'Blame line' },
      { '<leader>hd', gitsigns.diffthis, 'Diff against index' },
      {
        '<leader>hQ',
        function()
          gitsigns.setqflist 'all'
        end,
        'Quickfix all hunks',
      },
      {
        '<leader>hq',
        function()
          gitsigns.setqflist()
        end,
        'Quickfix buffer hunks',
      },
    }

    for _, map in ipairs(maps) do
      vim.keymap.set('n', map[1], map[2], { desc = 'git ' .. map[3] })
    end

    vim.keymap.set('n', '<leader>hD', function()
      gitsigns.diffthis '@'
    end, { desc = 'git diff against last commit' })

    vim.keymap.set('v', '<leader>hs', function()
      gitsigns.stage_hunk { vim.fn.line '.', vim.fn.line 'v' }
    end, { desc = 'git stage hunk' })

    vim.keymap.set('v', '<leader>hr', function()
      gitsigns.reset_hunk { vim.fn.line '.', vim.fn.line 'v' }
    end, { desc = 'git reset hunk' })
  end,
}
