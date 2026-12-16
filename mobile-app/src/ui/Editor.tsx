import {useState} from 'react';
import {Alert, Modal, Platform, Switch, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Button, Card, Chip, ChipRow, ErrorNote, Field, Screen, Text} from './kit';
import {useTheme} from './theme';
import {ClockField,DayField,MomentField,MonthField} from './DateFields';
import {noticeTouches,touched} from '@/lib/presence';
import {api} from '@/lib/api';
import {useSession} from '@/lib/session';
import {ask} from '@/lib/ask';

export type Values = Record<string, any>;
type Choice = {id:string;name:string};
export type Form = {
 /** Space-separated "key:type". A trailing ! on a date type means it can't be cleared. Types: day, clock (HH:MM), time (exact moment), month, bool, number, phone, email, name, long, secret, team, many, a|b|c, pick (one of `choices`, or none). */
 title:string; fields:string; values?:Values; choices?:Record<string,Choice[]>;
 path?:string; method?:string; submit?:(values:Values)=>Promise<unknown>;
 after?:(result:Values)=>void; label?:string;
 labels?:Record<string,string>; hint?:string;
 /** A way to delete what is being edited. Closes the form once it has been done. */
 remove?:{label:string;title:string;body?:string;run:()=>Promise<unknown>};
};
/** A field's name as a person would read it: ownerId → Owner, memberIds → Members, startDate → Start date. */
export const human=(key:string)=>key.replace(/Id(s?)$/,'$1').replace(/Min$/,' (minutes)').replace(/(?<=[a-z])[A-Z]/g,l=>' '+l.toLowerCase()).replace(/_/g,' ').replace(/^./,l=>l.toUpperCase());
export function confirmDelete(title:string,action:()=>Promise<unknown>){
 Alert.alert(title,'This cannot be undone.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>void action().catch(e=>Alert.alert(e.message))}]);
}
export function Editor({form,close,refresh}:{form:Form;close:()=>void;refresh:()=>void}){
 const {home}=useSession();const {c}=useTheme();const {top}=useSafeAreaInsets();
 const [data,set]=useState<Values>({...form.values});
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const update=(key:string,v:unknown)=>{touched();set(old=>({...old,[key]:v}))};
 // Moving the start moves the end with it, so the length stays the same.
 const moment=(key:string,v:string|null)=>set(old=>({...old,[key]:v,...(key==='start'&&v&&old.start&&old.end?{end:new Date(+new Date(old.end)+(+new Date(v)-+new Date(old.start))).toISOString()}:{})}));
 const fields=form.fields.split(' ').filter(Boolean);
 async function save(){
  if(busy)return;
  setBusy(true);setError('');
  try{
   const result = form.submit ? await form.submit(data) : await api(form.path!,{method:form.method,json:data});
   close();refresh();form.after?.(result as Values);
  }catch(e){setError((e as Error).message);setBusy(false)}
 }
 // Android draws this form behind the clock; an iPhone already starts it lower.
 return <Modal presentationStyle="pageSheet" onRequestClose={()=>{if(!busy)close()}}><View style={{flex:1,backgroundColor:c.bg,paddingTop:Platform.OS==='android'?top:0}} {...noticeTouches}>
  <Screen keyboardShouldPersistTaps="handled">
   <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}><Text v="h2">{form.title}</Text><Button label="Cancel" kind="ghost" disabled={busy} onPress={close}/></View>
   {!!form.hint&&<Text v="small" tone="ink2">{form.hint}</Text>}
   <Card style={{gap:16}}>{fields.map(spec=>{
    const [key,kind]=spec.split(':');const type=kind?.replace('!','');const label=form.labels?.[key]??human(key);const value=data[key];
    const options=form.choices?.[key]??(type==='team'||type==='many'?home?.team:type?.includes('|')?type.split('|').map(id=>({id,name:human(id)})):undefined);
    if(type==='bool')return <View key={key} style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}><Text>{label}</Text><Switch value={!!value} onValueChange={v=>update(key,v)}/></View>;
    if(options)return <View key={key} style={{gap:6}}><Text v="small">{label}</Text><ChipRow>{options.map(o=>{
      const on=type==='many'?(value??[]).includes(o.id):value===o.id;
      return <Chip key={o.id} on={on} label={o.name} onPress={()=>update(key,type==='many'?on?value.filter((x:string)=>x!==o.id):[...(value??[]),o.id]:on&&(type==='team'||type==='pick')?null:o.id)}/>
    })}</ChipRow></View>;
    const when={label,value,required:kind?.endsWith('!')};
    if(type==='day')return <DayField key={key} {...when} onChange={v=>update(key,v)}/>;
    if(type==='clock')return <ClockField key={key} {...when} onChange={v=>update(key,v)}/>;
    if(type==='month')return <MonthField key={key} {...when} onChange={v=>update(key,v)}/>;
    if(type==='time')return <MomentField key={key} {...when} dayOnly={!!data.allDay} onChange={v=>moment(key,v)}/>;
    return <Field key={key} label={label} value={String(value??'')} onChangeText={v=>update(key,v)} secureTextEntry={type==='secret'} autoCapitalize={type==='name'?'words':type==='long'?'sentences':'none'} autoCorrect={type==='long'} keyboardType={type==='number'?'decimal-pad':type==='phone'?'phone-pad':type==='email'?'email-address':'default'} multiline={type==='long'}/>
   })}</Card>
   {!!error&&<ErrorNote text={error}/>}
   <Button label={form.label??'Save'} onPress={save} busy={busy}/>
   {form.remove&&<Button label={form.remove.label} icon="trash" kind="danger" disabled={busy} onPress={()=>ask(form.remove!.title,form.remove!.body??'This cannot be undone.','Delete',async()=>{
    setBusy(true);setError('');
    try{await form.remove!.run();close();refresh()}catch(e){setError((e as Error).message);setBusy(false)}
   })}/>}
  </Screen>
 </View></Modal>
}

