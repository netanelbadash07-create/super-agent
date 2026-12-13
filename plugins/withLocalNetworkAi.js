// Lets the app reach a local AI server (Ollama, LM Studio) on the home Wi-Fi over plain http.
// Android blocks plain http by default; every other connection of the app stays https.
const { withAndroidManifest } = require('expo/config-plugins');
module.exports = function withLocalNetworkAi(config) {
  return withAndroidManifest(config, (c) => {
    const app = c.modResults.manifest.application?.[0];
    if (app) app.$['android:usesCleartextTraffic'] = 'true';
    return c;
  });
};
