import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.belajarsoal.app',
  appName: 'BelajarSoal',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: true,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 0, // Ini akan menyembunyikan splash screen saat peluncuran
    },
  },
};

export default config;

