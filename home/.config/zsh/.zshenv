# Mise owns the shared toolchain. Zsh reads this file, not ~/.zshenv, when
# ZDOTDIR is already exported, so the shims are set in both places.
for dir in "$HOME/.local/share/mise/shims"; do
  case ":$PATH:" in
    *":$dir:"*) ;;
    *) export PATH="$dir:$PATH" ;;
  esac
done

# Secrets come from fnox: the service uses `fnox exec` and an interactive
# shell loads them in .zshrc. Nothing plaintext is sourced here.
