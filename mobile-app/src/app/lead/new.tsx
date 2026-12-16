import { router } from 'expo-router';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Button, Chip, ChipRow, ErrorNote, Field, Screen, Text, tap } from '@/ui/kit';
import { Select } from '@/ui/Select';

export default function NewLead() {
  const { home, can } = useSession();
  const [f, setF] = useState({ fullName: '', phone: '', email: '', course: '', enquirySource: '', stage: 'New', ownerId: home?.me.id ?? '' });
  const lists = home?.lists;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    setBusy(true); setError('');
    try {
      const r = await api<{ id: string; _status: string }>('/api/contacts', { json: { ...f, source: 'Manual', ownerId: f.ownerId || undefined } });
      tap('success');
      router.replace(`/lead/${r.id}`);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <Screen>
      <Field label="Full name" value={f.fullName} onChangeText={set('fullName')} placeholder="e.g. Priya Sharma" autoCapitalize="words" autoFocus />
      <Field label="Mobile" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" placeholder="+61 4xx xxx xxx" textContentType="telephoneNumber" />
      <Field label="Email" value={f.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" placeholder="name@email.com" />
      {lists?.courses.length ? <Select label="Course" value={f.course} onChange={set('course')} options={[{ id: '', name: 'Not sure yet' }, ...lists.courses.map((x) => ({ id: x, name: x }))]} />
        : <Field label="Course or interest" value={f.course} onChangeText={set('course')} placeholder="What they asked about" />}
      {lists?.enquirySources.length ? <Select label="How they heard about you" value={f.enquirySource} onChange={set('enquirySource')} options={[{ id: '', name: 'Not known' }, ...lists.enquirySources.map((x) => ({ id: x, name: x }))]} />
        : <Field label="How they heard about you" value={f.enquirySource} onChangeText={set('enquirySource')} placeholder="Walk-in, referral, Instagram…" />}
      <Text v="caption" tone="ink2" style={{ marginLeft: 4 }}>Stage</Text>
      <ChipRow>{(home?.stages ?? []).filter((s) => !s.closed).map((s) => <Chip key={s.key} label={s.key} color={s.color} on={f.stage === s.key} onPress={() => set('stage')(s.key)} />)}</ChipRow>
      {can('leads', 2) && (
        <>
          <Text v="caption" tone="ink2" style={{ marginLeft: 4 }}>Owner</Text>
          <ChipRow>
            <Chip label="Auto-assign" on={!f.ownerId} onPress={() => set('ownerId')('')} />
            {(home?.team ?? []).map((m) => <Chip key={m.id} label={m.id === home?.me.id ? 'Me' : m.name} color={m.color} on={f.ownerId === m.id} onPress={() => set('ownerId')(m.id)} />)}
          </ChipRow>
        </>
      )}
      {!!error && <ErrorNote text={error} />}
      <Button label="Save lead" icon="check" busy={busy} disabled={!f.fullName.trim()} onPress={save} />
      <Text v="caption" tone="ink3" style={{ textAlign: 'center' }}>If this phone or email is already a lead, Zentra updates that lead instead of adding a duplicate.</Text>
    </Screen>
  );
}
