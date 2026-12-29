/**
 * Capacitor configuration prepared for future Android APK / AAB packaging.
 * Android platform is intentionally not added in this frontend-only phase.
 */
export interface CapacitorReadyConfig {
  appId: string;
  appName: string;
  webDir: string;
  server: {
    androidScheme: 'https';
  };
  plugins: {
    Keyboard: {
      resize: 'body' | 'native' | 'none';
      resizeOnFullScreen: boolean;
    };
    StatusBar: {
      overlaysWebView: boolean;
      style: 'DEFAULT' | 'LIGHT' | 'DARK';
    };
  };
}

const capacitorConfig: CapacitorReadyConfig = {
  appId: 'ir.shadhosh.app',
  appName: 'شاد هوش',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    Keyboard: {
      resize: 'body',
      resizeOnFullScreen: true,
    },
    StatusBar: {
      overlaysWebView: false,
      style: 'DEFAULT',
    },
  },
};

export default capacitorConfig;
