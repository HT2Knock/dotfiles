-- mini.icons owns the icon set; mini.surround is installed as its dependency
-- because both come from the same suite and share the module name.
return {
  src = 'https://github.com/nvim-mini/mini.icons',
  deps = { 'https://github.com/echasnovski/mini.surround' },
  setup = function()
    require('mini.icons').setup {}

    require('mini.surround').setup {
      mappings = {
        add = 'sa',
        delete = 'sd',
        find = 'sf',
        find_left = 'sF',
        highlight = 'sh',
        replace = 'sr',

        suffix_last = 'l',
        suffix_next = 'n',
      },
    }
  end,
}
