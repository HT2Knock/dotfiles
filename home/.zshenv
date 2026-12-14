# OpenSSH sends TERM only in the pty request, and Tailscale SSH starts the
# login shell through login(1), which sets TERM=dumb. Use a real terminal
# type. Keep an explicitly dumb TERM in non-interactive shells.
case ${TERM-} in
  ""|unknown)
    export TERM=xterm-256color
    ;;
  dumb)
    if [[ -o interactive ]]; then
      export TERM=xterm-256color
    fi
    ;;
esac

export EDITOR="nvim"
export TERMINAL="ghostty"
export BROWSER="$HOME/dotfiles/scripts/agent-browser-open.sh"

export XDG_CONFIG_HOME="$HOME/.config"
export XDG_CACHE_HOME="$HOME/.cache"
export XDG_DATA_HOME="$HOME/.local/share"

export ZDOTDIR="$XDG_CONFIG_HOME/zsh"
export NOTES_DIR="$HOME/JT-notes"

# Mise owns the shared toolchain. The shims come first so that a login shell,
# a script and an editor all resolve the same nvim, LSP servers and formatters.
for dir in "$HOME/.local/share/mise/shims" "$HOME/.opencode/bin" "$HOME/.local/bin"; do
    case ":$PATH:" in
        *":$dir:"*) ;;
        *) export PATH="$dir:$PATH" ;;
    esac
done

# The OS group adds one file, for example the macOS browser and notes paths.
[[ -f "$ZDOTDIR/zshenv-local" ]] && source "$ZDOTDIR/zshenv-local"
