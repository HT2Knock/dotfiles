-- Plugin management with the native `vim.pack` module.
--
-- Every plugin lives in one module under `lua/plugins/`. A module returns a
-- table with `src`, optional `deps`, optional `lazy` triggers, and `setup`.
-- `M.setup` installs and loads the set, then registers the lazy triggers.
--
-- `vim.pack.add` does not source plugin/ files inside init.lua by default, so
-- an eager plugin passes `load = true`. A lazy plugin stays on the runtime
-- path until `M.load` runs `:packadd`.
local M = {}

---@class PluginModule
---@field src string Git URL
---@field version? string|vim.VersionRange Tag, branch, or version range for src
---@field deps? string[] Git URLs that must load first
---@field lazy? { event?: string[], ft?: string[] } Triggers; nil loads at startup
---@field setup? fun() Runs once, after the plugin is on the runtime path

---@type table<string, PluginModule>
local modules = {
  autotag = require 'plugins.autotag',
  blink = require 'plugins.blink',
  colorscheme = require 'plugins.colorscheme',
  conform = require 'plugins.conform',
  csv = require 'plugins.csv',
  debug = require 'plugins.debug',
  fzf = require 'plugins.fzf',
  git_conflict = require 'plugins.git_conflict',
  gitsigns = require 'plugins.gitsigns',
  leetcode = require 'plugins.leetcode',
  lint = require 'plugins.lint',
  lualine = require 'plugins.lualine',
  mermaid = require 'plugins.mermaid',
  mini = require 'plugins.mini',
  obsidian = require 'plugins.obsidian',
  render_markdown = require 'plugins.render_markdown',
  treesitter = require 'plugins.treesitter',
  whichkey = require 'plugins.whichkey',
}

local loaded = {}

---@param src string
---@return string
local function pack_name(src)
  local base = src:gsub('%.git$', '')
  return base:match '([^/]+)$' or base
end

---Dependency URLs first, then the plugin URL, so `:packadd` runs in order.
---@param module PluginModule
---@param seen table<string, boolean>
---@return string[] urls
---@return table[] specs
local function specs(module, seen)
  local urls = {}
  local list = {}
  for _, dep in ipairs(module.deps or {}) do
    if not seen[dep] then
      seen[dep] = true
      table.insert(urls, dep)
      table.insert(list, dep)
    end
  end
  if not seen[module.src] then
    seen[module.src] = true
    table.insert(urls, module.src)
    if module.version then
      table.insert(list, { src = module.src, version = module.version })
    else
      table.insert(list, module.src)
    end
  end
  return urls, list
end

---@param keys string[]
---@return { key: string, module: PluginModule }[]
local function ordered(keys)
  local list = {}
  for _, key in ipairs(keys) do
    table.insert(list, { key = key, module = modules[key] })
  end
  return list
end

---Load one lazy plugin, its dependencies, and its setup, once.
---@param key string
function M.load(key)
  if loaded[key] then
    return
  end
  loaded[key] = true

  local module = assert(modules[key], 'unknown plugin module: ' .. key)
  local urls = specs(module, {})
  for _, src in ipairs(urls) do
    vim.cmd.packadd(pack_name(src))
  end

  if module.setup then
    module.setup()
  end
end

---@param key string
---@param module PluginModule
local function register_lazy(key, module)
  local lazy = module.lazy or {}
  local load = function()
    M.load(key)
  end

  if lazy.event then
    vim.api.nvim_create_autocmd(lazy.event, { once = true, callback = load, desc = 'Load ' .. key })
  end

  if lazy.ft then
    vim.api.nvim_create_autocmd('FileType', { pattern = lazy.ft, once = true, callback = load, desc = 'Load ' .. key })
  end
end

function M.setup()
  local eager_keys = {}
  local lazy_keys = {}

  for key, module in pairs(modules) do
    if module.lazy then
      table.insert(lazy_keys, key)
    else
      table.insert(eager_keys, key)
    end
  end

  table.sort(eager_keys)
  table.sort(lazy_keys)

  local seen = {}
  local eager_specs = {}
  for _, item in ipairs(ordered(eager_keys)) do
    local _, list = specs(item.module, seen)
    vim.list_extend(eager_specs, list)
  end
  vim.pack.add(eager_specs, { confirm = false, load = true })

  for _, item in ipairs(ordered(eager_keys)) do
    loaded[item.key] = true
    if item.module.setup then
      item.module.setup()
    end
  end

  for _, item in ipairs(ordered(lazy_keys)) do
    local _, list = specs(item.module, {})
    vim.pack.add(list, { confirm = false, load = false })
    register_lazy(item.key, item.module)
  end
end

M.pack_name = pack_name

return M
