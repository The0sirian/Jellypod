// Expo config plugin: every Icon Composer file in assets/icons/ becomes an alternate app icon, picked in
// Settings > App Icon. The file name (letters and digits only) is the name shown there.
const fs = require('fs');
const path = require('path');
const { withDangerousMod, withInfoPlist, withXcodeProject, IOSConfig } = require('expo/config-plugins');

const iconsIn = (projectRoot) => {
  const dir = path.join(projectRoot, 'assets', 'icons');
  if (!fs.existsSync(dir)) return [];
  const names = fs.readdirSync(dir).filter((f) => f.endsWith('.icon')).map((f) => f.slice(0, -5)).sort();
  const bad = names.find((n) => !/^[A-Za-z0-9]+$/.test(n));
  if (bad) throw new Error(`assets/icons/${bad}.icon: use only letters and digits in the name`);
  return names;
};

module.exports = function withAlternateIcons(config) {
  config = withInfoPlist(config, (cfg) => {
    cfg.modResults.JellypodAlternateIcons = iconsIn(cfg.modRequest.projectRoot);
    return cfg;
  });
  config = withDangerousMod(config, [
    'ios',
    (cfg) => {
      const { projectRoot, platformProjectRoot, projectName } = cfg.modRequest;
      for (const name of iconsIn(projectRoot)) {
        fs.cpSync(path.join(projectRoot, 'assets', 'icons', `${name}.icon`),
          path.join(platformProjectRoot, projectName, `${name}.icon`), { recursive: true });
      }
      return cfg;
    },
  ]);
  return withXcodeProject(config, (cfg) => {
    const { projectRoot, projectName } = cfg.modRequest;
    const names = iconsIn(projectRoot);
    if (!names.length) return cfg;
    const project = cfg.modResults;
    for (const name of names) {
      IOSConfig.XcodeUtils.addResourceFileToGroup({
        filepath: `${projectName}/${name}.icon`, groupName: projectName, project, isBuildFile: true,
      });
    }
    for (const [, configuration] of Object.entries(project.pbxXCBuildConfigurationSection())) {
      const settings = configuration.buildSettings;
      if (!settings?.PRODUCT_NAME) continue; // the app target's configurations only
      settings.ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = `"${names.join(' ')}"`;
      settings.ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS = 'YES';
    }
    return cfg;
  });
};