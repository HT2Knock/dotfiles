return {
  src = 'https://github.com/folke/which-key.nvim',
  setup = function()
    require('which-key').setup {
      preset = 'helix',
      spec = {
        { '<leader>s', group = '[S]earch', icon = '󱙓' },
        { '<leader>t', group = '[T]oggle', icon = '' },
        { '<leader>f', group = '[F]ind', icon = '󰈞' },
        { '<leader>g', group = '[G]it', icon = '' },
        { '<leader>h', group = '[H]unk', icon = '' },
        { '<leader>c', group = '[C]ode', icon = '' },
        { '<leader>n', group = '[N]otes', icon = '' },
        { '<leader>m', group = 'Debug [M]aster', icon = '󰃤' },
        { '<leader>d', group = '[D]ebug print', icon = '' },
        { '<leader>x', group = '[X] Lists', icon = '' },
      },
    }
  end,
}
