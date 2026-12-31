import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// assetsInlineLimit 0 keeps fonts as files, which the content security policy requires.
export default defineConfig({ plugins: [react()], build: { assetsInlineLimit: 0, target: 'es2022' } });
