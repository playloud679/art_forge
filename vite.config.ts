import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// One self-contained dist/index.html that also works when opened from disk (file://).
export default defineConfig({ plugins: [viteSingleFile()], base: './' })
