import { defineConfig } from 'vite';
import { resolve } from 'path';
export default defineConfig({
    build: {
        outDir: 'dist',
        lib: {
            entry: resolve(__dirname, 'src/sandbox/code.ts'),
            name: 'code',
            fileName: 'code',
            formats: ['es'],
        },
        rollupOptions: {
            output: {
                entryFileNames: 'code.js',
            },
        },
        target: 'es2020',
        minify: false,
    },
    define: {
        'process.env.NODE_ENV': JSON.stringify('production'),
    },
});
