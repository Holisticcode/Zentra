import { Alert, Platform } from 'react-native';
import type { Stage } from './types';

/** Asks before doing something that can't be taken back. */
export function ask(title: string, body: string, ok: string, run: () => void, style: 'destructive' | 'default' = 'destructive') {
  if (Platform.OS === 'web') { if (globalThis.confirm?.(`${title}\n\n${body}`)) run(); return; }
  Alert.alert(title, body, [{ text: 'Cancel', style: 'cancel' }, { text: ok, style, onPress: run }]);
}

/** Moving to a closing stage sends emails and ad results, so it is checked first. Other moves just happen. */
export function confirmStage(who: string, stage: Stage, run: () => void) {
  if (!stage.closed) return run();
  ask(`Move ${who} to ${stage.key}?`, 'This closes the lead and clears its follow-up. Any email set up for this stage goes out, and the result is sent to the ad platform if that’s switched on.', 'Move', run, 'default');
}
