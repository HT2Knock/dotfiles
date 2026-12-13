-- Page a full-screen program, or scroll the scrollback.
--
-- Copy mode reads the scrollback. A full-screen program draws on the alternate
-- screen, which has no scrollback, so copy mode cannot page it. This action
-- writes Page Up or Page Down to the program instead. Enter it with prefix
-- ctrl+u and prefix ctrl+d, in keys.lua.

---@type 'com.superlogical.terminal'
local TERMINAL_CREATOR = 'com.superlogical.terminal'

local ALT_SCREEN = { [47] = true, [1047] = true, [1049] = true }

---@param block_id string
---@return boolean
local function on_alternate_screen(block_id)
  local modes = rex.block.call(TERMINAL_CREATOR, 'modes', { block_id = block_id })
  if modes == nil then
    return false
  end

  for _, mode in ipairs(modes.modes or {}) do
    if ALT_SCREEN[mode.number] and mode.set then
      return true
    end
  end
  return false
end

rex.action {
  name = 'scroll_step',
  title = 'Scroll Step',
  description = 'Scroll one page, or page a full-screen program.',
  category = 'Panes',
  keywords = 'scroll page up down history',
  args = { direction = 'string' },
  run = function(ctx, args)
    local block_id = ctx.block_id
    if block_id == nil then
      error('scroll_step needs a terminal pane', 0)
    end

    local up = args.direction == 'up'
    if on_alternate_screen(block_id) then
      local _, err = rex.block.call(TERMINAL_CREATOR, 'write', {
        block_id = block_id,
        data = up and '\27[5~' or '\27[6~',
      })
      if err ~= nil then
        error(err, 0)
      end
    else
      rex.client.queue(up and 'client.scroll.page_up' or 'client.scroll.page_down')
    end
  end,
}
