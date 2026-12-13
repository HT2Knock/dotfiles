-- Picker. fzf-lua owns file finding, grep, LSP lists, and `vim.ui.select`.
local function fzf()
  return require 'fzf-lua'
end

local function open_terminal()
  vim.cmd 'botright 16split'
  vim.cmd.terminal()
  vim.cmd.startinsert()
end

---@type { [1]: string, [2]: string, [3]: string, [4]: string }[]
local mappings = {
  { 'n', '<leader><space>', 'files', 'Find Files' },
  { 'n', '<leader>,', 'buffers', 'Buffers' },
  { 'n', '<leader>:', 'command_history', 'Command History' },
  { 'n', '<leader>fC', 'colorschemes', 'Colorschemes' },
  { 'n', '<leader>fg', 'git_files', 'Find Git Files' },
  { 'n', '<leader>fr', 'oldfiles', 'Recent' },

  { 'n', '<leader>gb', 'git_branches', 'Git Branches' },
  { 'n', '<leader>gl', 'git_commits', 'Git Log' },
  { 'n', '<leader>gL', 'git_bcommits', 'Git Log Line' },
  { 'n', '<leader>gs', 'git_status', 'Git Status' },
  { 'n', '<leader>gS', 'git_stash', 'Git Stash' },
  { 'n', '<leader>gf', 'git_bcommits', 'Git Log File' },

  { 'n', '<leader>s"', 'registers', 'Registers' },
  { 'n', '<leader>sa', 'autocmds', 'Autocmds' },
  { 'n', '<leader>sb', 'blines', 'Buffer Lines' },
  { 'n', '<leader>sB', 'lgrep_curbuf', 'Grep Open Buffers' },
  { 'n', '<leader>sc', 'command_history', 'Command History' },
  { 'n', '<leader>sC', 'commands', 'Commands' },
  { 'n', '<leader>sd', 'diagnostics_workspace', 'Diagnostics' },
  { 'n', '<leader>sD', 'diagnostics_document', 'Buffer Diagnostics' },
  { 'n', '<leader>sh', 'help_tags', 'Help Pages' },
  { 'n', '<leader>sH', 'highlights', 'Highlights' },
  { 'n', '<leader>sv', 'serverlist', 'Language servers' },
  { 'n', '<leader>sj', 'jumps', 'Jumps' },
  { 'n', '<leader>sk', 'keymaps', 'Keymaps' },
  { 'n', '<leader>sl', 'loclist', 'Location List' },
  { 'n', '<leader>sm', 'marks', 'Marks' },
  { 'n', '<leader>sM', 'man_pages', 'Man Pages' },
  { 'n', '<leader>sq', 'quickfix', 'Quickfix List' },
  { 'n', '<leader>sR', 'resume', 'Resume' },
  { 'n', '<leader>ss', 'lsp_document_symbols', 'LSP Symbols' },
  { 'n', '<leader>sS', 'lsp_live_workspace_symbols', 'LSP Workspace Symbols' },
  { 'n', '<leader>su', 'undotree', 'Undo History' },
  { 'n', '<leader>sg', 'live_grep', 'Live Grep' },
  { 'x', '<leader>sw', 'grep_visual', 'Grep Selection' },
  { 'n', '<leader>sw', 'grep_cword', 'Grep Word' },

  { 'n', 'gd', 'lsp_definitions', 'Goto Definition' },
  { 'n', 'gD', 'lsp_declarations', 'Goto Declaration' },
  { 'n', 'grr', 'lsp_references', 'References' },
  { 'n', 'gri', 'lsp_implementations', 'Goto Implementation' },
  { 'n', 'grt', 'lsp_typedefs', 'Goto Type Definition' },
  { 'n', 'gai', 'lsp_incoming_calls', 'Calls Incoming' },
  { 'n', 'gao', 'lsp_outgoing_calls', 'Calls Outgoing' },
}

return {
  src = 'https://github.com/ibhagwan/fzf-lua',
  setup = function()
    fzf().setup {}

    -- fzf-lua backs both `vim.ui.select` and the `z=` spell suggestion list.
    fzf().register_ui_select()

    for _, map in ipairs(mappings) do
      vim.keymap.set(map[1], map[2], function()
        fzf()[map[3]]()
      end, { desc = map[4], silent = true })
    end

    vim.keymap.set('n', '<leader>ff', function()
      fzf().files()
    end, { desc = 'Find Files' })

    vim.keymap.set('n', '<leader>fc', function()
      fzf().files { cwd = vim.fn.stdpath 'config' }
    end, { desc = 'Find Config File' })

    vim.keymap.set('n', '<leader>fp', function()
      fzf().files { cwd = vim.fs.joinpath(vim.fn.stdpath 'data', 'site/pack/core/opt') }
    end, { desc = 'Search for packages' })

    vim.keymap.set('n', '<leader>e', function()
      local name = vim.api.nvim_buf_get_name(0)
      fzf().files { cwd = name == '' and vim.fn.getcwd() or vim.fs.dirname(name) }
    end, { desc = 'File Explorer' })

    vim.keymap.set('n', '<C-\\>', open_terminal, { desc = 'Toggle Terminal' })

    vim.keymap.set('n', '<leader>gg', function()
      vim.cmd 'botright 16split'
      vim.cmd.terminal 'lazygit'
      vim.cmd.startinsert()
    end, { desc = 'Lazygit' })
  end,
}
