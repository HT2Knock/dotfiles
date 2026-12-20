return {
  src = 'https://github.com/SpechtLabs/mermaid.nvim',
  lazy = { ft = { 'markdown', 'mermaid' } },
  setup = function()
    local render = require 'mermaid.render'
    local render_diagram = render.render
    render.render = function(src, config, target, cb)
      if render.renderer(config) ~= 'mmdc' then
        return render_diagram(src, config, target, cb)
      end
      -- The mmdc branch returns without calling target, so the diagram size stays nil.
      return render_diagram(src, config, target, function(err, res)
        if not err then
          target(res.natural.width, res.natural.height)
        end
        cb(err, res)
      end)
    end
    require('mermaid').setup {
      renderer = 'mmdc',
      cmd = { mmdc = vim.fn.stdpath 'config' .. '/bin/mmdc-chrome.sh' },
    }
  end,
}
