import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api } from '@/lib/api';
import { addDays } from '@/lib/format';
import { useDraft } from '@/lib/drafts';
import { useSession } from '@/lib/session';
import { WhenPick } from '@/ui/DatePick';
import { Button, Chip, ErrorNote, Field, Screen, Text, tap } from '@/ui/kit';

/** After a call: pick what happened, and the stage and next follow-up are set for you. */
export default function LogCall() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { home } = useSession();
  const outcomes = home?.callOutcomes ?? [];
  const [pick, setPick] = useState<number | null>(null);
  const [fu, setFu] = useState<string | null>(null);
  const [note, setNote, clearNote] = useDraft(id && `lead-call-note:${id}`); // kept if they leave before saving
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const choose = (i: number) => {
    setPick(i);
    const days = outcomes[i].followUpDays;
    if (days) { const d = addDays(new Date(), days); d.setHours(10, 0, 0, 0); setFu(d.toISOString()); } else setFu(null);
  };
  const save = async () => {
    if (pick === null) return;
    const o = outcomes[pick];
    setBusy(true); setError('');
    try {
      await api(`/api/contacts/${id}/call`, { json: { label: o.label, stage: o.stage, outcomeReason: o.outcome, nextFollowUp: fu, note: note.trim() || undefined } });
      clearNote(); tap('success'); router.back();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <Screen>
      {name && <Text v="small" tone="ink2">Call with {name}</Text>}
      <View style={{ gap: 8 }}>
        <Text v="h2">How did it go?</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {outcomes.map((o, i) => <Chip key={o.label} label={o.label} on={pick === i} color={home?.stages.find((s) => s.key === o.stage)?.color} onPress={() => choose(i)} />)}
        </View>
      </View>
      {pick !== null && (
        <>
          <Text v="small" tone="ink3">Stage becomes <Text v="small" style={{ fontWeight: '700' }}>{outcomes[pick].stage}</Text>.</Text>
          {outcomes[pick].followUpDays !== null && <WhenPick value={fu} onChange={setFu} />}
          <Field label="Note (optional)" value={note} onChangeText={setNote} multiline placeholder="Anything worth remembering for next time" />
          {!!error && <ErrorNote text={error} />}
          <Button label="Save call" icon="check" busy={busy} onPress={save} />
        </>
      )}
    </Screen>
  );
}
