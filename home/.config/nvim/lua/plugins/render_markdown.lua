-- Render markdown in the buffer. Lazy: only a markdown buffer pays for it.
return {
  src = 'https://github.com/MeanderingProgrammer/render-markdown.nvim',
  deps = { 'https://github.com/nvim-mini/mini.icons' },
  lazy = { ft = { 'markdown' } },
  setup = function()
    require('render-markdown').setup {}
  end,
}
