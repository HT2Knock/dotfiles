-- Obsidian notes. Lazy: a command opens it the first time. See config/keymaps.lua
-- for the keys, which load the plugin before they run its command.
return {
  src = 'https://github.com/obsidian-nvim/obsidian.nvim',
  -- No trigger: config/keymaps.lua calls `pack.load 'obsidian'` before a note
  -- command runs, so the plugin arrives on first use.
  lazy = {},
  setup = function()
    require('obsidian').setup {
      workspaces = {
        {
          name = 'personal',
          path = '~/workspace/github.com/T2Knock/JT-notes',
        },
      },
      daily_notes = {
        folder = 'dailies',
        template = 'daily_note.md',
        default_tags = { 'daily-notes' },
        workdays_only = false,
      },
      picker = {
        name = 'fzf-lua',
      },
      templates = {
        folder = 'templates',
        date_format = '%Y-%m-%d',
        time_format = '%H:%M',
        substitutions = {
          yesterday = function()
            return os.date('%Y-%m-%d', os.time() - 86400)
          end,
          tomorrow = function()
            return os.date('%Y-%m-%d', os.time() + 86400)
          end,
          year = function()
            return os.date '%Y'
          end,
          month = function()
            return os.date '%m'
          end,
        },
        customizations = {
          weekly_review = {
            notes_subdir = 'review/weeklies',
            note_id_func = function(title)
              local name = title:lower():gsub('[^%w%s_-]', ''):gsub('%s+', '_')
              return name
            end,
          },
        },
      },
      attachments = {
        folder = 'resources/imgs',
      },
      legacy_commands = false,
      ui = {
        enabled = false,
      },
      checkbox = {
        enabled = true,
        create_new = false,
        order = { ' ', 'x', '~', '!', '>' },
      },
      note_id_func = function(title)
        local name = title:lower():gsub('[^%w%s_-]', ''):gsub('%s+', '_')
        return name
      end,
      footer = { enabled = false },
    }
  end,
}
