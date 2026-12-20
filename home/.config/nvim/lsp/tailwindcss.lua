---@type vim.lsp.Config
return {
  cmd = { 'tailwindcss-language-server', '--stdio' },
  filetypes = {
    'html',
    'css',
    'less',
    'sass',
    'scss',
    'javascript',
    'javascriptreact',
    'typescript',
    'typescriptreact',
    'astro',
    'svelte',
  },
  root_markers = { 'tailwind.config.js', 'tailwind.config.ts', 'tailwind.config.cjs', 'package.json', '.git' },
  settings = {
    tailwindCSS = {
      validate = true,
      classFunctions = { 'clsx', 'cn', 'cva', 'twMerge' },
    },
  },
}
