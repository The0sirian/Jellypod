# Home screen widget (shelved 2026-12-09)

## Result
- A test widget builds, installs through Sideloadly, draws, and shows its button.
- Sharing data between app and widget does **not** work. The app reported:
  `plist: group.com.theosirian.jellypod`, `profile: no groups`, `used: none`.
  The signed app has no app group permission, so app code cannot fix it.
- The tap counter did not count for the same reason.

## Approved design concept (not built)
- iPod style: screen left, click wheel right, using the app's body, wheel and accent colours.
- Previous, play/pause and next work in the widget; other taps open the app. Small size: wheel only.
- Later: a version per skin.

## Options if picked up again
1. Shortcut widget (free, no sharing): taps open Jellypod for Shuffle, Random Album or Now Playing.
   No song info, cover, play/pause or app colours. Opening by tap is untested.
2. Paid Apple Developer account: likely allows the full design (untested).

## Lessons
- expo-widgets does not run in Expo Go.
- The unsigned build needs an ad-hoc `codesign` step so entitlements exist in the `.ipa`.
- To bring the test back: save the block below as `widget.patch`, run `git apply widget.patch`,
  then `npx expo install expo-widgets @expo/ui` (the patch leaves out `package-lock.json`).
  The code may need updating if these files have changed since.

## Test code
````diff
diff --git a/.github/workflows/ios-build.yml b/.github/workflows/ios-build.yml
index cd187db..299d56f 100644
--- a/.github/workflows/ios-build.yml
+++ b/.github/workflows/ios-build.yml
@@ -63,6 +63,19 @@ jobs:
             build | tee xcodebuild.log | { grep -E '(error|warning: .*deprecated|BUILD )' || true; }
           test -d "build/Build/Products/Release-iphoneos/${APP_NAME}.app"
 
+      # Ad-hoc signature only so the app group entitlement is there for Sideloadly to read.
+      - name: Embed entitlements
+        run: |
+          APP="build/Build/Products/Release-iphoneos/${APP_NAME}.app"
+          # Inside out: codesign refuses an app whose nested code is unsigned.
+          find "$APP/Frameworks" -maxdepth 1 \( -name '*.framework' -o -name '*.dylib' \) -exec codesign --force --sign - {} \;
+          codesign --force --sign - --entitlements ios/ExpoWidgetsTarget/ExpoWidgetsTarget.entitlements "$APP/PlugIns/ExpoWidgetsTarget.appex"
+          codesign --force --sign - --entitlements "ios/${APP_NAME}/${APP_NAME}.entitlements" "$APP"
+          codesign -d --entitlements - "$APP/PlugIns/ExpoWidgetsTarget.appex"
+          codesign -d --entitlements - "$APP"
+          # Is the widget's fallback design inside the extension? Prints a count above 0.
+          find "$APP/PlugIns/ExpoWidgetsTarget.appex" -name ExpoWidgetsLayoutRegistry.json -print -exec grep -c TestWidget {} \;
+
       - name: Package unsigned .ipa
         run: |
           mkdir -p Payload
diff --git a/app.json b/app.json
index 2703781..4fa14f2 100644
--- a/app.json
+++ b/app.json
@@ -37,11 +37,24 @@
       ],
       "expo-image",
       "./plugins/withSiriIntents",
-      "./plugins/withAlternateIcons"
+      "./plugins/withAlternateIcons",
+      "./plugins/withWidgetGroupFix",
+      [
+        "expo-widgets",
+        {
+          "widgets": [
+            {
+              "name": "TestWidget",
+              "displayName": "Jellypod test",
+              "description": "Checks that widgets work",
+              "ios": { "supportedFamilies": ["systemSmall"], "initialLayout": "src/widgets/TestWidget.tsx" }
+            }
+          ]
+        }
+      ]
     ],
     "experiments": {
       "typedRoutes": true
     }
   }
 }
-
diff --git a/app/_layout.tsx b/app/_layout.tsx
index 0737749..a7cf96a 100644
--- a/app/_layout.tsx
+++ b/app/_layout.tsx
@@ -14,6 +14,7 @@ import { initDownloads } from '../src/downloads/manager';
 import { playerStore } from '../src/player/player';
 import { loadLastSync } from '../src/sync/offlineData';
 import { checkServer, startNetworkWatcher, syncPendingProgress } from '../src/sync/sync';
+import { startWidgets } from '../src/widgets/startWidgets';
 
 // A link straight to another screen still has the skin underneath it.
 export const unstable_settings = { anchor: 'index' };
@@ -25,6 +26,7 @@ function RootStack() {
 
   useEffect(() => {
     getDb();
+    startWidgets();
     void loadMusicAssistant();
     // Here and not in a skin: App Settings must never save over settings that haven't been read.
     loadSettings()
diff --git a/package.json b/package.json
index 56fde3a..e2decc6 100644
--- a/package.json
+++ b/package.json
@@ -3,6 +3,7 @@
   "version": "1.0.0",
   "main": "expo-router/entry",
   "dependencies": {
+    "@expo/ui": "~58.1.0",
     "@expo/vector-icons": "^15.0.2",
     "@jellyfin/sdk": "^1.0.2",
     "axios": "^1.21.1",
@@ -23,6 +24,7 @@
     "expo-sensors": "~58.0.5",
     "expo-sqlite": "~58.0.18",
     "expo-status-bar": "~58.0.5",
+    "expo-widgets": "~58.0.31",
     "react": "19.3.0",
     "react-native": "0.88.1",
     "react-native-safe-area-context": "~5.11.1",
diff --git a/plugins/withWidgetGroupFix.js b/plugins/withWidgetGroupFix.js
new file mode 100644
index 0000000..7da1168
--- /dev/null
+++ b/plugins/withWidgetGroupFix.js
@@ -0,0 +1,90 @@
+// Sideloading renames the app group when it re-signs, but expo-widgets reads the old name from
+// Info.plist. Patch its Swift to take the real name from the provisioning profile instead.
+// shortcut: edits node_modules during prebuild, drop it once expo-widgets handles re-signing.
+const { withDangerousMod } = require('expo/config-plugins');
+const fs = require('fs');
+const path = require('path');
+
+const LOOKUP = `public static var appGroupIdentifier: String? = signedAppGroup()
+
+  private static var declaredGroup: String? {
+    Bundle.main.object(forInfoDictionaryKey: "ExpoWidgetsAppGroupIdentifier") as? String
+  }
+
+  // nil: no readable profile (App Store or simulator).
+  private static func profileGroups() -> [String]? {
+    guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
+          let data = try? Data(contentsOf: url),
+          let text = String(data: data, encoding: .isoLatin1),
+          let start = text.range(of: "<?xml"),
+          let end = text.range(of: "</plist>"),
+          let xml = String(text[start.lowerBound..<end.upperBound]).data(using: .isoLatin1),
+          let profile = (try? PropertyListSerialization.propertyList(from: xml, format: nil)) as? [String: Any],
+          let entitlements = profile["Entitlements"] as? [String: Any] else {
+      return nil
+    }
+    return (entitlements["com.apple.security.application-groups"] as? [String] ?? []).sorted()
+  }
+
+  private static func canOpen(_ group: String) -> Bool {
+    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) != nil
+  }
+
+  private static func signedAppGroup() -> String? {
+    guard let groups = profileGroups() else { return declaredGroup }
+    let usable = groups.filter { canOpen($0) }
+    return usable.first { $0.contains(declaredGroup ?? "") } ?? usable.first ?? groups.first
+  }
+
+  // Test only: a sideloaded build has no console.
+  static var groupReport: String {
+    var lines = ["plist: " + (declaredGroup ?? "none")]
+    if let groups = profileGroups() {
+      if groups.isEmpty { lines.append("profile: no groups") }
+      for group in groups { lines.append("profile: " + group + (canOpen(group) ? " (open)" : " (closed)")) }
+    } else {
+      lines.append("no profile")
+    }
+    lines.append("used: " + (appGroupIdentifier ?? "none"))
+    return lines.joined(separator: "\\n")
+  }`;
+
+const PATCHES = [
+  [
+    'ios/WidgetsStorage.swift',
+    'public static var appGroupIdentifier: String? = Bundle.main.object(forInfoDictionaryKey: "ExpoWidgetsAppGroupIdentifier") as? String',
+    LOOKUP,
+  ],
+  [
+    'ios/WidgetsModule.swift',
+    'Constant("widgetsDirectory")',
+    'Constant("groupReport") { () -> String in WidgetsStorage.groupReport }\n\n    Constant("widgetsDirectory")',
+  ],
+  // Test only: lets the fallback design show what was found.
+  [
+    'ios/Widgets/WidgetsLayoutRegistry.swift',
+    'return embeddedWidgets[name]?.initialProps\n',
+    'var props = embeddedWidgets[name]?.initialProps ?? [:]\n    props["group"] = WidgetsStorage.groupReport\n    return props\n',
+  ],
+];
+
+function patchWidgets() {
+  const root = path.dirname(require.resolve('expo-widgets/package.json'));
+  for (const [file, from, to] of PATCHES) {
+    const target = path.join(root, file);
+    const source = fs.readFileSync(target, 'utf8');
+    if (source.includes(to)) continue;
+    // Fail the build rather than ship an unpatched widget.
+    if (!source.includes(from)) throw new Error(`withWidgetGroupFix: ${file} has changed`);
+    fs.writeFileSync(target, source.replace(from, () => to));
+  }
+  // The original has no imports and the lookup needs Foundation.
+  const storage = path.join(root, 'ios/WidgetsStorage.swift');
+  const code = fs.readFileSync(storage, 'utf8');
+  if (!code.startsWith('import Foundation')) fs.writeFileSync(storage, `import Foundation
+
+${code}`);
+}
+
+module.exports = (config) => withDangerousMod(config, ['ios', (c) => (patchWidgets(), c)]);
+module.exports.patchWidgets = patchWidgets;
diff --git a/src/widgets/TestWidget.tsx b/src/widgets/TestWidget.tsx
new file mode 100644
index 0000000..98c4893
--- /dev/null
+++ b/src/widgets/TestWidget.tsx
@@ -0,0 +1,21 @@
+// Throwaway: proves a sideloaded widget can read what the app writes. Blank widget = it cannot.
+import { Button, Text, VStack } from '@expo/ui/swift-ui';
+import { containerBackground, font } from '@expo/ui/swift-ui/modifiers';
+import { createWidget } from 'expo-widgets';
+
+// `group` only arrives when nothing was shared (see plugins/withWidgetGroupFix).
+type Props = { sentAt: string; taps: number; group?: string };
+
+function TestWidget(props: Props) {
+  'widget';
+  return (
+    <VStack modifiers={[containerBackground('#dedee2', 'widget')]}>
+      <Text>{props.sentAt ? `App sent ${props.sentAt}` : 'Nothing from app'}</Text>
+      {props.sentAt ? null : <Text modifiers={[font({ size: 9 })]}>{props.group ?? '?'}</Text>}
+      <Text>{`Taps: ${props.taps ?? 0}`}</Text>
+      <Button label="Tap" target="tap" onPress={() => ({ ...props, taps: (props.taps ?? 0) + 1 })} />
+    </VStack>
+  );
+}
+
+export default createWidget('TestWidget', TestWidget, { sentAt: '', taps: 0 });
diff --git a/src/widgets/startWidgets.ts b/src/widgets/startWidgets.ts
new file mode 100644
index 0000000..f9c2395
--- /dev/null
+++ b/src/widgets/startWidgets.ts
@@ -0,0 +1,21 @@
+import Constants, { ExecutionEnvironment } from 'expo-constants';
+import { Alert, Platform } from 'react-native';
+
+export function startWidgets() {
+  // Expo Go has no widget module, so it must not even be imported there.
+  if (Platform.OS !== 'ios' || Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return;
+  try {
+    // eslint-disable-next-line @typescript-eslint/no-require-imports
+    const widget = (require('./TestWidget') as typeof import('./TestWidget')).default;
+    widget.updateSnapshot({ sentAt: new Date().toLocaleTimeString(), taps: 0 });
+    // Test only: a sideloaded build has no console.
+    // eslint-disable-next-line @typescript-eslint/no-require-imports
+    const { widgetsDirectory } = require('expo-widgets') as typeof import('expo-widgets');
+    // eslint-disable-next-line @typescript-eslint/no-require-imports
+    const { requireNativeModule } = require('expo') as typeof import('expo');
+    const { groupReport } = requireNativeModule<{ groupReport?: string }>('ExpoWidgets');
+    Alert.alert('Widget test', `${widgetsDirectory ? 'Shared group works' : 'No shared group'}\n${groupReport ?? 'Module not patched'}`);
+  } catch (e) {
+    Alert.alert('Widget test failed', e instanceof Error ? e.message : String(e));
+  }
+}
````
