-- Treesitter highlighting and folding. nvim-treesitter installs the parsers;
-- the highlight, fold, indent, and selection features come from Neovim itself.
local parsers = {
  'bash',
  'c',
  'diff',
  'go',
  'gomod',
  'gosum',
  'html',
  'css',
  'javascript',
  'typescript',
  'tsx',
  'json',
  'lua',
  'luadoc',
  'markdown',
  'markdown_inline',
  'python',
  'query',
  'vim',
  'vimdoc',
  'yaml',
}

local function select(capture)
  return function()
    require('nvim-treesitter-textobjects.select').select_textobject(capture, 'textobjects')
  end
end

return {
  src = 'https://github.com/nvim-treesitter/nvim-treesitter',
  deps = {
    'https://github.com/nvim-treesitter/nvim-treesitter-context',
    'https://github.com/nvim-treesitter/nvim-treesitter-textobjects',
  },
  setup = function()
    require('nvim-treesitter').setup {
      install_dir = vim.fn.stdpath 'data' .. '/site',
    }
    require('nvim-treesitter').install(parsers)
    require('treesitter-context').setup {}
    require('nvim-treesitter-textobjects').setup {
      select = { lookahead = true },
    }

    vim.api.nvim_create_autocmd('FileType', {
      group = vim.api.nvim_create_augroup('treesitter_start', { clear = true }),
      callback = function(event)
        if not pcall(vim.treesitter.start, event.buf) then
          return
        end
        vim.wo.foldexpr = 'v:lua.vim.treesitter.foldexpr()'
        vim.wo.foldmethod = 'expr'
        vim.bo.indentexpr = "v:lua.require'nvim-treesitter'.indentexpr()"
      end,
    })

    local pairs_to_map = {
      af = '@function.outer',
      ['if'] = '@function.inner',
      ab = '@block.outer',
      ib = '@block.inner',
      al = '@loop.outer',
      il = '@loop.inner',
      aa = '@parameter.outer',
      ia = '@parameter.inner',
    }

    for lhs, capture in pairs(pairs_to_map) do
      vim.keymap.set({ 'x', 'o' }, lhs, select(capture), { desc = 'Select ' .. capture })
    end

    vim.keymap.set({ 'n', 'o', 'x' }, ']f', function()
      require('nvim-treesitter-textobjects.move').goto_next_start('@function.outer', 'textobjects')
    end, { desc = 'Next function' })

    vim.keymap.set({ 'n', 'o', 'x' }, ']F', function()
      require('nvim-treesitter-textobjects.move').goto_previous('@function.outer', 'textobjects')
    end, { desc = 'Previous function' })

    vim.keymap.set('n', '[;', function()
      require('treesitter-context').go_to_context(vim.v.count1)
    end, { desc = 'Go upward in context', silent = true })

    vim.keymap.set('n', '<leader>tt', function()
      local buf = vim.api.nvim_get_current_buf()
      if vim.treesitter.highlighter.active[buf] then
        vim.treesitter.stop(buf)
        vim.notify 'Treesitter highlighting off'
      else
        vim.treesitter.start(buf)
        vim.notify 'Treesitter highlighting on'
      end
    end, { desc = 'Toggle treesitter highlighting' })
  end,
}
