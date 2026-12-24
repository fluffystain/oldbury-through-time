import { existsSync } from 'node:fs';
import { defineConfig } from 'vite';
// Relative base: the same build works at a domain root, a GitHub Pages project path, or any sub-folder.
export default defineConfig({ base: './', define: { __HAS_PRIVATE__: JSON.stringify(existsSync('public/private/manifest.json')) }, build: { target: 'es2022', chunkSizeWarningLimit: 900 } });
