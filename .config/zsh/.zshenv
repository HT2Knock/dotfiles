# Mise owns the shared toolchain. Zsh reads this file, not ~/.zshenv, when
# ZDOTDIR is already exported, so the shims are set in both places.
for dir in "$HOME/.local/share/mise/shims"; do
  case ":$PATH:" in
    *":$dir:"*) ;;
    *) export PATH="$dir:$PATH" ;;
  esac
done

# Load private keys. Keep that file plain KEY=value lines, without `export`:
# systemd reads the same file through EnvironmentFile (see
# .config/systemd/user/opencode.service) and cannot parse shell syntax.
if [[ -r "$HOME/.secrets/opencode-env.zsh" ]]; then
  set -a
  source "$HOME/.secrets/opencode-env.zsh"
  set +a
fi
