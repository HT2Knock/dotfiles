---@type vim.lsp.Config
return {
  cmd = { 'tailwindcss-language-server', '--stdio' },
  filetypes = {
    'html',
    'css',
    'less',
    'postcss',
    'sass',
    'scss',
    'javascript',
    'javascriptreact',
    'typescript',
    'typescriptreact',
    'astro',
  },
  root_markers = { 'tailwind.config.js', 'tailwind.config.ts', 'tailwind.config.cjs', 'package.json', '.git' },
  settings = {
    tailwindCSS = {
      validate = true,
      classFunctions = { 'clsx', 'cn', 'cva', 'twMerge' },
    },
  },
}
