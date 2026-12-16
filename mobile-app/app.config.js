// One app, two versions of its settings:
//   local (the default)   "Zentra Workspace", its own ID, plain HTTP allowed, for trying things against a local server
//   store (ZENTRA_RELEASE=1)   "Zentra", the ID of the app already in the stores, HTTPS only
// .github/workflows/app-release.yml makes the store version. RELEASE.md explains the whole process.
const fs = require('node:fs');
const path = require('node:path');

const release = process.env.ZENTRA_RELEASE === '1';
// Only for a server that sends notifications. The live website doesn't.
const push = process.env.EXPO_PUBLIC_SERVER_EXTRAS === '1';
const build = Number(process.env.ZENTRA_BUILD || 1);
const server = process.env.EXPO_PUBLIC_WORKSPACE_URL || '';
if (release && !/^https:\/\/[\w.-]+$/.test(server)) throw new Error('A store build needs EXPO_PUBLIC_WORKSPACE_URL, such as https://zentra.example.com');

// The same ID on iPhone and Android. It is already live on Google Play, so it can never change.
const id = release ? 'au.com.holisticgroup.zentra' : 'au.com.holisticgroup.zentra.workspace.local';
// From the Firebase console. Without it the Android app works but can't receive notifications.
const google = process.env.GOOGLE_SERVICES_FILE || './google-services.json';
const hasGoogle = fs.existsSync(path.resolve(__dirname, google));

module.exports = {
  expo: {
    name: release ? 'Zentra' : 'Zentra Workspace',
    slug: release ? 'zentra' : 'zentra-workspace-local',
    scheme: release ? 'zentra' : 'zentra-local',
    version: '2.0.0', // the stores have 1.x; raise this for every store release
    icon: './assets/icon.png',
    userInterfaceStyle: 'automatic',
    updates: { enabled: false },
    ios: {
      bundleIdentifier: id,
      buildNumber: String(build),
      supportsTablet: true,
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false, // only the phone's own HTTPS
        ...(release ? { NSAppTransportSecurity: { NSAllowsArbitraryLoads: false } } : {
          NSLocalNetworkUsageDescription: 'Connect to the local Zentra workspace.',
          NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
        }),
      },
    },
    android: {
      package: id,
      versionCode: build,
      adaptiveIcon: {
        backgroundColor: '#5A4AE0',
        foregroundImage: './assets/android-icon-foreground.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
      blockedPermissions: ['android.permission.RECORD_AUDIO', 'android.permission.SYSTEM_ALERT_WINDOW'],
      ...(push && hasGoogle ? { googleServicesFile: google } : {}),
    },
    plugins: [
      'expo-router',
      'expo-secure-store',
      ['expo-splash-screen', { backgroundColor: '#5A4AE0', image: './assets/splash-icon.png', imageWidth: 96, dark: { backgroundColor: '#090B14' } }],
      ...(push ? [['expo-notifications', { icon: './assets/notification-icon.png', color: '#5A4AE0', defaultChannel: 'default', mode: release ? 'production' : 'development' }]] : []),
      ...(release ? [] : [['expo-build-properties', { android: { usesCleartextTraffic: true } }]]),
    ],
  },
};
