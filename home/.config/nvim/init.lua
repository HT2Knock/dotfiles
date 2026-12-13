require 'config.options'
require('config.pack').setup()
require 'config.lsp'
require 'config.keymaps'
require 'config.autocommands'
require('vim._core.ui2').enable()

vim.cmd.colorscheme 'tokyonight'

vim.filetype.add {
  extension = {
    http = 'http',
    env = 'dosini',
  },
  pattern = {
    ['.*http%-client%.env%.json'] = 'json',
    ['.*%.env%..+'] = 'dosini',
  },
}
