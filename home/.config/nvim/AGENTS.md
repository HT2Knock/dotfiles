# Neovim configuration

Neovim 0.13 with the native stack:

- `vim.pack` for plugins, listed in `lua/config/pack.lua` and `lua/plugins/`.
- `vim.lsp` for language servers, one file per server in `lsp/`.
- `vim.treesitter` for highlight, fold, indent, and selection.
- `fzf-lua` for every picker, including `vim.ui.select`.

No lazy.nvim, no Mason, no nvim-lspconfig. The servers and formatters come from
`mise`, so add one there instead of installing a binary by hand.

## Layout

```text
init.lua              entry point
lua/config/options.lua    vim.o settings
lua/config/pack.lua       plugin registry, eager and lazy load
lua/config/lsp.lua        enable list, diagnostics, LspAttach
lua/config/keymaps.lua    global keys
lua/config/autocommands.lua  autocmds
lua/config/notes.lua      notes workspace path
lua/config/prose.lua      harper-ls gate, off by default
lua/plugins/*.lua         one module per plugin: src, deps, setup, lazy
lsp/*.lua             one server config per file
nvim-pack-lock.json   plugin revisions, committed
snippets/, spell/     snippets and spell additions
```

## Plugin module

A file in `lua/plugins/` returns a table. Register a new plugin in the
`modules` table in `lua/config/pack.lua`.

```lua
return {
  src = 'https://github.com/owner/plugin',
  deps = { 'https://github.com/owner/dep' },
  lazy = { ft = { 'markdown' } },          -- omit for startup load
  setup = function()
    require('plugin').setup {}
  end,
}
```

- `vim.pack.add` does not source `plugin/` files inside init.lua, so an eager
  plugin loads with `load = true` and a lazy plugin loads with `:packadd` from
  `pack.load`.
- A lazy plugin with no trigger stays off until code calls
  `require('config.pack').load '<key>'`. Obsidian works that way.
- Add a version with `version = vim.version.range '1'` when the plugin has a
  breaking major release.

## LSP server

`lsp/<name>.lua` returns a `vim.lsp.Config`. The file name is the client name
that `vim.lsp.enable` uses.

```lua
---@type vim.lsp.Config
return {
  cmd = { 'server-binary' },
  filetypes = { 'lua' },
  root_markers = { '.git' },
  settings = {},
}
```

Check that the binary resolves through the mise shims before you add a server:

```bash
command -v <server-binary>
```

## Checks

```bash
stylua --check .                       # formatting
nvim --headless +'checkhealth' +qa     # health
nvim --headless -c 'qa'                # config loads without an error
nvim --headless --startuptime /tmp/s.log -c 'qa'   # startup time
```

LSP attach test: open a file of the language and print the clients.

```bash
nvim --headless \
  -c 'edit main.go' \
  -c 'lua vim.wait(20000, function() return #vim.lsp.get_clients({ bufnr = 0 }) > 0 end, 100)' \
  -c 'lua print(vim.inspect(vim.tbl_map(function(c) return c.name end, vim.lsp.get_clients({ bufnr = 0 }))))' \
  -c 'qa'
```

After a plugin change, run `:packupdate` in Neovim, then commit
`nvim-pack-lock.json`.

## Style

Format with stylua. `.stylua.toml` sets 160 columns, two spaces, Unix line
endings, `AutoPreferSingle` quotes, and `call_parentheses = "None"`.

Use `snake_case` for modules, functions, and variables, and
`SCREAMING_SNAKE_CASE` for constants. Add LuaCATS annotations to LSP configs
and public functions. Use `pcall` for operations that can fail and `vim.uv` for
filesystem calls.
