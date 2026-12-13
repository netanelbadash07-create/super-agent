// Network rules for the Android app.
// 1. Plain http is allowed so the app can reach a local AI server (Ollama, LM Studio) on the home Wi-Fi.
// 2. Certificates the user installed on the phone are trusted, next to the system ones. Filtered internet
//    services in Israel (NetFree, Rimon and similar) work by checking secure traffic with their own certificate,
//    which the user installs. Android apps ignore such certificates unless the app opts in, so without this the
//    app sees "no internet" even though Chrome works.
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const XML = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="true">
    <trust-anchors>
      <certificates src="system" />
      <certificates src="user" />
    </trust-anchors>
  </base-config>
</network-security-config>
`;

module.exports = function withLocalNetworkAi(config) {
  config = withAndroidManifest(config, (c) => {
    const app = c.modResults.manifest.application?.[0];
    if (app) {
      app.$['android:usesCleartextTraffic'] = 'true';
      app.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    }
    return c;
  });
  return withDangerousMod(config, ['android', async (c) => {
    const dir = path.join(c.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'network_security_config.xml'), XML);
    return c;
  }]);
};
