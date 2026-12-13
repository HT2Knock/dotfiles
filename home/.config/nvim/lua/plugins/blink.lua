-- Completion. lazydev gives the Lua buffers the Neovim runtime types.
return {
  src = 'https://github.com/saghen/blink.cmp',
  version = vim.version.range '1',
  deps = {
    'https://github.com/rafamadriz/friendly-snippets',
    'https://github.com/folke/lazydev.nvim',
  },
  setup = function()
    require('lazydev').setup {
      library = {
        { path = '${3rd}/luv/library', words = { 'vim%.uv' } },
        { path = vim.fn.stdpath 'data' .. '/site/pack/core/opt/lazydev.nvim', words = { 'lazydev' } },
      },
    }

    require('blink.cmp').setup {
      keymap = {
        preset = 'default',
      },
      appearance = {
        nerd_font_variant = 'mono',
      },
      completion = {
        documentation = { auto_show = true, auto_show_delay_ms = 500 },
        ghost_text = { enabled = false },
      },
      sources = {
        default = { 'lsp', 'path', 'snippets', 'lazydev', 'buffer' },
        providers = {
          lazydev = { module = 'lazydev.integrations.blink', score_offset = 100 },
        },
      },
      fuzzy = { implementation = 'prefer_rust_with_warning' },
      signature = { enabled = true },
    }
  end,
}
