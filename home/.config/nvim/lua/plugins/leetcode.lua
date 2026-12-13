local LEETCODE_ARG = 'leetcode.nvim'

return {
  src = 'https://github.com/kawre/leetcode.nvim',
  deps = {
    'https://github.com/nvim-lua/plenary.nvim',
    'https://github.com/MunifTanjim/nui.nvim',
  },
  setup = function()
    require('leetcode').setup {
      arg = LEETCODE_ARG,
      lang = 'golang',
      picker = { provider = 'fzf-lua' },
      storage = {
        home = vim.fn.expand '$HOME' .. '/workspace/github.com/T2Knock/leetcode',
      },
    }
  end,
}
