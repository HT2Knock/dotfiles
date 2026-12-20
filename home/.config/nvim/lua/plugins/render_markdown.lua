-- Render markdown in the buffer. Lazy: only a markdown buffer pays for it.
return {
  src = 'https://github.com/MeanderingProgrammer/render-markdown.nvim',
  deps = {
    'https://github.com/nvim-mini/mini.icons',
    'https://github.com/cavanaug/render-markdown-mermaid.nvim',
  },
  lazy = { ft = { 'markdown' } },
  setup = function()
    require('render-markdown').setup {}
    require('render-markdown-mermaid').setup {
      auto_setup_render_markdown = false,
      replace = true,
    }
  end,
}
