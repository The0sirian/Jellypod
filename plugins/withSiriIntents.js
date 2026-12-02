// Expo config plugin: adds plugins/JellypodIntents.swift (App Intents / Siri actions) to the main iOS app target.
const fs = require('fs');
const path = require('path');
const { withDangerousMod, withXcodeProject, IOSConfig } = require('expo/config-plugins');

const FILE = 'JellypodIntents.swift';

module.exports = function withSiriIntents(config) {
  config = withDangerousMod(config, [
    'ios',
    (cfg) => {
      const name = cfg.modRequest.projectName;
      const dest = path.join(cfg.modRequest.platformProjectRoot, name, FILE);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(cfg.modRequest.projectRoot, 'plugins', FILE), dest);
      return cfg;
    },
  ]);
  return withXcodeProject(config, (cfg) => {
    const name = cfg.modRequest.projectName;
    IOSConfig.XcodeUtils.addBuildSourceFileToGroup({
      filepath: `${name}/${FILE}`,
      groupName: name,
      project: cfg.modResults,
    });
    return cfg;
  });
};
