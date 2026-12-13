return {
  src = 'https://github.com/folke/tokyonight.nvim',
  setup = function()
    require('tokyonight').setup {
      style = 'night',
      styles = {
        sidebars = 'normal',
        floats = 'normal',
      },
      on_highlights = function(hl)
        hl.DapStoppedLine = {
          bg = '#2d3f76',
        }
      end,
    }
  end,
}
