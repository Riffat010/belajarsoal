import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import process from 'node:process';

export default defineConfig(({ mode }) => {
  // 1. Muat variabel environment dari file .env
  const env = loadEnv(mode, process.cwd(), '');

  // 2. Ambil API KEY. 
  // Prioritas: VITE_API_KEY -> API_KEY -> GEMINI_API_KEY2 -> GEMINI_API_KEY -> String Kosong
  // Ini memastikan apapun nama variabel yang Anda pakai di .env akan terbaca.
  const apiKey = env.VITE_API_KEY || env.API_KEY || env.GEMINI_API_KEY2 || env.GEMINI_API_KEY || '';

  return {
    plugins: [
      react(),
    ],
    define: {
      // 3. "Hardcode" API Key ke dalam hasil build (folder dist)
      // Ini membuat Android bisa membaca kuncinya tanpa butuh file .env lagi saat runtime di HP
      'process.env.API_KEY': JSON.stringify(apiKey)
    },
    build: {
        // Optimasi untuk HP: Pecah file JS yang besar agar tidak bikin lag
        chunkSizeWarningLimit: 1600,
        rollupOptions: {
            output: {
                manualChunks(id) {
                    if (id.includes('node_modules')) {
                        return 'vendor';
                    }
                }
            }
        }
    }
  };
});