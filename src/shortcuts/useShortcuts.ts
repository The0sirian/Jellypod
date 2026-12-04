import { useEffect } from 'react';
import { onSiriLink, reportSiriResult } from '../player/nativeGapless';
import { paramsOfLink, runShortcut, shortcutStore } from './shortcuts';

/** Plays what Siri asks for. Each skin calls this from the component that stays mounted while it is in use. */
export function useShortcuts() {
  // Siri actions of the standalone build arrive through the native module.
  useEffect(() => onSiriLink((url) => shortcutStore.set({ request: paramsOfLink(url) })), []);

  // A Siri Shortcut link (jellypod://play?...) waits in the store until a skin is up.
  const shortcut = shortcutStore.use((s) => s.request);
  useEffect(() => {
    if (!shortcut) return;
    shortcutStore.set({ request: null });
    runShortcut(shortcut).then(reportSiriResult).catch((e) => {
      console.warn('[shortcut] failed:', e instanceof Error ? e.message : e);
      reportSiriResult("That didn't work");
    });
  }, [shortcut]);
}
