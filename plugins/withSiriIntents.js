// Expo config plugin: adds plugins/JellypodIntents.swift (App Intents / Siri actions) to the main iOS app target.
const fs = require('fs');
const path = require('path');
const { withDangerousMod, withXcodeProject, IOSConfig } = require('expo/config-plugins');

const FILES = ['JellypodIntents.swift', 'JellypodSpeakerIntents.swift'];

module.exports = function withSiriIntents(config) {
  config = withDangerousMod(config, [
    'ios',
    (cfg) => {
      const name = cfg.modRequest.projectName;
      const dir = path.join(cfg.modRequest.platformProjectRoot, name);
      fs.mkdirSync(dir, { recursive: true });
      for (const file of FILES) fs.copyFileSync(path.join(cfg.modRequest.projectRoot, 'plugins', file), path.join(dir, file));
      return cfg;
    },
  ]);
  return withXcodeProject(config, (cfg) => {
    const name = cfg.modRequest.projectName;
    for (const file of FILES) {
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({
        filepath: `${name}/${file}`,
        groupName: name,
        project: cfg.modResults,
      });
    }
    return cfg;
  });
};
