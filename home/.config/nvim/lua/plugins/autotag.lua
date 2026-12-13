return {
  src = 'https://github.com/windwp/nvim-ts-autotag',
  lazy = { event = { 'InsertEnter' } },
  setup = function()
    require('nvim-ts-autotag').setup {}
  end,
}
