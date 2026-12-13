return {
  src = 'https://github.com/akinsho/git-conflict.nvim',
  lazy = { event = { 'BufRead' } },
  setup = function()
    require('git-conflict').setup {}

    vim.keymap.set('n', '<leader>gx', '<cmd>GitConflictListQf<cr>', { desc = 'List git conflicts in quickfix' })
  end,
}
