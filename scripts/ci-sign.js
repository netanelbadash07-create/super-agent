// CI only: make the release build use the project's own signing key (from repository secrets).
const fs = require('fs');
const file = process.argv[2];
let g = fs.readFileSync(file, 'utf8');
if (!g.includes("signingConfigs {")) throw new Error('signingConfigs block not found');
g = g.replace(/signingConfigs \{/, `signingConfigs {
        release {
            storeFile file('release.keystore')
            storePassword System.getenv('KEYSTORE_PASSWORD')
            keyAlias 'superagent'
            keyPassword System.getenv('KEYSTORE_PASSWORD')
        }`);
// In the buildTypes.release block, switch from the debug key to the release key.
const bt = g.indexOf('buildTypes {');
if (bt < 0) throw new Error('buildTypes block not found');
const rel = g.indexOf('release {', bt);
const next = g.indexOf('signingConfig signingConfigs.debug', rel);
if (rel < 0 || next < 0) throw new Error('could not find the release build type signing line');
g = g.slice(0, next) + 'signingConfig signingConfigs.release' + g.slice(next + 'signingConfig signingConfigs.debug'.length);
fs.writeFileSync(file, g);
console.log('release signing configured');
