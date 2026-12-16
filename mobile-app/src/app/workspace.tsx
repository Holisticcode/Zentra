import {Stack, router, useLocalSearchParams} from 'expo-router';
import {useEffect,useState} from 'react';
import {Alert,Linking,View} from 'react-native';
import {api} from '@/lib/api';
import {useApi} from '@/lib/useApi';
import {useSession} from '@/lib/session';
import {dashboard} from '@/lib/website';
import {modules,config,open} from '@/lib/modules';
import {shareFile,upload} from '@/lib/files';
import {Button,Card,Chip,ChipRow,Empty,ErrorNote,Field,Loading,Row,Screen,Text} from '@/ui/kit';
import {confirmDelete,Editor,human,type Form,type Values} from '@/ui/Editor';
import {Report} from '@/ui/Report';
import {Analytics} from '@/ui/Analytics';
import {Administration} from '@/ui/Administration';

const routes:Record<string,string>={insights:'mobile/insights',team:'team/dashboard',followups:'contacts',calendar:'events',email:'mail/messages',log:'mobile/log',members:'team',keys:'config/api-keys',roles:'config/roles',master:'config/master',workspace:'settings',integrations:'settings',smtp:'settings'};
const choices:Record<string,string[]>={dashboard:['7','30','90'],reports:['attendance','tasks','leads','calls','followups'],followups:['today','overdue','uncalled','tomorrow'],email:['INBOX','Sent'],calls:['All','inbound','outbound']};
const projectFields='name clientName code description:long status:live|paused|done priority:normal|high|critical|low startDate:day endDate:day ownerId:team memberIds:many archived:bool';
const eventFields='title type:meeting|call|follow_up|reminder|other allDay:bool start:time! end:time! location description:long memberIds:many reminderMin:number';
/** A day and time on this phone, as an exact moment. */
const moment=(day:string,time:string)=>new Date(day+'T'+time).toISOString();
const chipLabels:Record<string,string>={7:'7 days',30:'30 days',90:'90 days',followups:'Follow-ups',uncalled:'Not called yet',INBOX:'Inbox'};
const shortDate=(v:string)=>new Date(v+'T12:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});
const date=(v:string)=>v?new Date(v).toLocaleString():'';
const errors=(e:Error)=>Alert.alert('Zentra',e.message);
function query(values:Values){return '?'+Object.entries(values).filter(([,v])=>v).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&')}
function csv(data:Values){
 const rows:Values[]=[];
 function walk(x:unknown,section:string){
  if(!x||typeof x!=='object')return;
  const row:Values={section};
  for(const [k,v] of Object.entries(x)){
   if(v&&typeof v==='object')walk(v,Array.isArray(x)?section:k);
   else if(v!=null)row[k]=v;
  }
  if(Object.keys(row).length>1)rows.push(row);
 }
 walk(data,'Report');
 const keys=Array.from(new Set(rows.flatMap(r=>Object.keys(r))));
 return [keys,...rows.map(r=>keys.map(k=>r[k]??''))].map(row=>row.map(v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"').join(',')).join('\r\n');
}
export default function Workspace(){
 const {module:k,id='',title=''}=useLocalSearchParams<{module:string;id?:string;title?:string}>();
 const {home,can}=useSession();
 const admin=config.find(([key])=>key===k);
 const item=modules.find(([key])=>key===k);
 const extra:Record<string,string>={password:'',smtp:'cfg_emails',revenue:'forecasts',shares:'planner',search:''};
 const allowed=home&&(item?can(k)&&(k!=='dashboard'||can('leads')):admin?can(admin[2],k==='data'?1:2):Object.hasOwn(extra,k)&&(!extra[k]||can(extra[k],k==='smtp'?2:1)));
 if(!allowed||!home||id&&!/^[\w-]+$/.test(id))return <Screen><Stack.Screen options={{title:'Zentra'}}/><Empty title="This page is unavailable"/></Screen>;
 return <Page key={k+id} k={k} id={id} title={title||item?.[1]||admin?.[1]||human(k)} today={home.today}/>
}
function Page({k,id,title,today}:{k:string;id:string;title:string;today:string}){
 const {home,can,refresh,signIn,signOut,server}=useSession();
 const [form,edit]=useState<Form|null>(null);
 const [filter,choose]=useState(choices[k]?.[0]??'All');
 const [term,type]=useState('');
 const [q,search]=useState('');
 const [page,setPage]=useState(1);
 useEffect(()=>{const t=setTimeout(()=>{search(term.trim());setPage(1)},term?300:0);return ()=>clearTimeout(t)},[term]); // searches as they type, like Leads
 const [limit,more]=useState(30);
 const [range,rangeSet]=useState<Values>({from:today.slice(0,8)+'01',to:today,period:today.slice(0,7)});
 const {from,to,period,who}=range;
 const detail=k==='email'&&id;
 const path=k==='shares'?'/api/planner/'+id+'/shares':'/api/'+(routes[k]||k)+(detail?'/'+id:'');
 const params:Record<string,Values>={
  dashboard:{days:filter},reports:{type:filter,from,to,who},campaigns:{from:period,to:period},forecasts:{period},revenue:{period},
  calendar:{from:moment(from,'00:00:00'),to:moment(to,'23:59:59'),who},planner:{from,to},calls:{direction:filter==='All'?'':filter,member:who,from,to:to+'T23:59:59'},
  email:{folder:filter,q,page},documents:{q},followups:{followup:filter,q,page,per:50},search:{q,per:15}
 };
 const skip=['password','companies','data','import','search'].includes(k);
 const {data:d,loading,error,pull,refreshing,reload}=useApi<any>(skip?null:path+query(params[k]??{}),'',k==='dashboard'&&home?()=>dashboard(Number(filter),home):undefined);
 const leads=useApi<Values>(k==='search'&&q&&can('leads')?'/api/contacts'+query({q,per:20}):null);
 const tasks=useApi<Values[]>(k==='search'&&q&&can('tasks')?'/api/tasks'+query({q,state:'all'}):null);
 const refreshAll=()=>{void reload();void refresh().catch(()=>{})};
 const button=(label:string,onPress:()=>void)=><Button kind="secondary" label={label} onPress={onPress}/>;
 const add=(label:string,fields:string,values:Values={},endpoint=path,method='POST')=>button(label,()=>edit({title:label,fields,values,path:endpoint,method,...(endpoint==='/api/mail/send'&&{label:'Send',labels:{body:'Message'}})}));
 const remove=(url:string,label:string)=>confirmDelete('Delete '+label+'?',async()=>{await api(url,{method:'DELETE'});refreshAll()});
 const attach=(endpoint:string)=>button('Attach file',()=>void upload(endpoint).then(refreshAll).catch(errors));
 const share=(endpoint:string,name:string)=>button('Open or share',()=>void shareFile(endpoint,name).catch(errors));
 const cards=(rows:Values[],render:(r:Values)=>React.ReactNode)=>!rows.length?<Empty title="No records found"/>:<>{rows.slice(0,limit).map((r,i)=><Card key={r.id??i} style={{gap:8}}>{render(r)}</Card>)}{limit<rows.length&&button('Show more',()=>more(limit+30))}</>;
 const lead=(r:Values)=><Row title={r.fullName} sub={[r.stage,r.phone,r.nextFollowUp&&date(r.nextFollowUp)].filter(Boolean).join(' · ')} onPress={()=>router.push('/lead/'+r.id)}/>;
 const report=['dashboard','insights','forecasts','campaigns','team','reports','revenue'].includes(k);
 const filterItems=choices[k];
 const rangeFields=['reports','planner','calendar','calls'].includes(k)?'from:day! to:day!'+(k==='planner'?'':' who:team'):['forecasts','campaigns','revenue'].includes(k)?'period:month!':'';
 return <><Stack.Screen options={{title}}/><Screen onRefresh={pull} refreshing={refreshing} keyboardShouldPersistTaps="handled">
 {rangeFields&&button(rangeFields.startsWith('period')?new Date(period+'-15T12:00:00').toLocaleDateString(undefined,{month:'long',year:'numeric'}):shortDate(from)+' to '+shortDate(to),()=>edit({title:'Date range',fields:rangeFields,values:range,submit:async v=>{
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(v.period)||!/^\d{4}-\d\d-\d\d$/.test(v.from)||!/^\d{4}-\d\d-\d\d$/.test(v.to)||v.from>v.to)throw Error('Check the date range.');
  rangeSet(v)
 }}))}
 {filterItems&&!detail&&<ChipRow>{filterItems.map(x=><Chip key={x} label={chipLabels[x]??human(x)} on={x===filter} onPress={()=>{choose(x);setPage(1)}}/>)}</ChipRow>}
 {['followups','email','documents','search'].includes(k)&&!detail&&<Field label="Search" returnKeyType="search" value={term} onChangeText={type} onSubmitEditing={()=>{search(term.trim());setPage(1)}}/>}
 {k==='search'&&q&&<>{(leads.error||tasks.error)&&<Text>{leads.error||tasks.error}</Text>}{(leads.loading||tasks.loading)&&!leads.data&&!tasks.data?<Loading/>:!leads.error&&!tasks.error&&!leads.data?.items?.length&&!tasks.data?.length&&<Empty title="No records found"/>}{!!leads.data?.items?.length&&cards(leads.data.items,lead)}{!!tasks.data?.length&&cards(tasks.data,r=><Row title={r.title} sub={r.status} onPress={()=>router.push('/task/'+r.id)}/>)}</>}
 {loading&&<Loading/>}{error&&<ErrorNote text={error} onRetry={reload}/>}
 {k==='password'&&button('Change password',()=>edit({title:'Change password',fields:'current:secret next:secret',submit:async v=>{
  await api('/api/auth/password',{json:v});
  // That ended every session, this one too: sign straight back in. It opens the same company.
  try{if(!home?.me.email)throw Error();await signIn(home.me.email,v.next,server);Alert.alert('Password changed')}
  catch{void signOut();Alert.alert('Password changed','Sign in with your new password.')}
 }}))}
 {report&&d&&<><Analytics k={k} d={d} period={period} edit={edit} refresh={refreshAll}/>{button('Share as a spreadsheet',()=>void shareFile('',k+'.csv',csv(d)).catch(errors))}</>}
 {k==='forecasts'&&button('Revenue received',()=>open('revenue'))}
 {k==='revenue'&&can('forecasts',2)&&add('Record revenue','amount:number receivedOn:day! memberId:team reference note',{receivedOn:today})}
 {k==='campaigns'&&can(k,2)&&add('Record spend','campaign period:month! amount:number',{period})}
 {k==='followups'&&d&&cards(d.items,lead)}
 {k==='calls'&&<>{add('Log call','phone direction:outbound|inbound durationSec:number outcome summary:long',{direction:'outbound'})}{d&&<><Report title="Summary" data={d.stats}/>{cards(d.rows,r=><Row title={r.contactName||r.c.toNumber||r.c.fromNumber||r.c.direction} sub={[r.memberName,date(r.c.startedAt),r.c.outcome,r.c.summary].filter(Boolean).join(' · ')} onPress={r.c.contactId&&can('leads')?()=>router.push('/lead/'+r.c.contactId):undefined}/>)}</>}</>}
 {k==='projects'&&<>{add('New project',projectFields,{status:'live',priority:'normal'})}{d&&cards(d,r=><><Row title={r.name} sub={r.status+' · '+r.openTasks+' tasks · '+r.openIssues+' issues'}/>{!!r.description&&<Text>{r.description}</Text>}{can('planner')&&button('Open plan',()=>open('planner',r.id,r.name))}{(can('projects',2)||can('tasks',2)||r.ownerId===home?.me.id)&&<>{add('Edit project',projectFields,r)}{button('Delete project, issues and plan',()=>remove(path+'?id='+r.id,r.name+' and its issues and plan'))}</>}</>)}</>}
 {k==='calendar'&&<>{add('New event',eventFields,{start:moment(today,'09:00'),end:moment(today,'10:00'),type:'meeting',reminderMin:15})}{d&&cards(d.filter((r:Values)=>r.kind==='event'),r=><><Row title={r.title} sub={[date(r.start),r.location].filter(Boolean).join(' · ')}/>{add('Edit event',eventFields,r,path+'/'+r.id,'PATCH')}{button('Delete event',()=>remove(path+'/'+r.id,r.title))}</>)}</>}
 {k==='planner'&&<>{add('New plan','name clientName memberIds:many ownerId:team')}{d&&cards(d,r=><Row title={r.name} sub={r.plannedInRange+' items'} onPress={()=>open(k,r.id,r.name)}/>)}</>}
 {k==='shares'&&<>{button('Create link',()=>edit({title:'Client link',fields:'name email canApprove:bool',values:{canApprove:false},path,after:r=>edit({title:'Copy link',fields:'url',values:r,submit:async()=>{},label:'Done'})}))}{d&&cards(d,r=><Row title={r.name} sub="Revoke access" onPress={()=>remove(path+'?share='+r.id,'client access')}/>)}</>}
 {k==='email'&&!id&&<>{add('Compose','to:email cc:email subject body:long',{},'/api/mail/send')}{add('Mailbox settings','email displayName username password:secret imapHost imapPort:number smtpHost smtpPort:number',{},'/api/mail/account')}{button('Sync mailbox',()=>void api('/api/mail/sync',{method:'POST'}).then(refreshAll).catch(errors))}{d&&cards(d.items,r=><Row title={r.subject||'No subject'} sub={r.fromAddr+' · '+r.snippet} onPress={()=>open(k,r.id,r.subject)}/>)}</>}
 {k==='email'&&id&&d&&<Card style={{gap:12}}><Text>{d.fromAddr}</Text><Text selectable>{d.textBody||d.snippet}</Text>{add('Reply','to:email cc:email subject body:long',{to:d.fromAddr,subject:'Re: '+d.subject,replyTo:id},'/api/mail/send')}</Card>}
 {['followups','email'].includes(k)&&!id&&d&&<View style={{flexDirection:'row',justifyContent:'space-between'}}>{page>1&&button('Previous',()=>setPage(page-1))}{d.items.length>=(k==='email'?100:50)&&button('Next',()=>setPage(page+1))}</View>}
 {k==='documents'&&<>{can(k,2)&&attach(path)}{d&&cards(d,({d:file,uploader})=><><Row title={file.name} sub={uploader}/>{file.storage==='drive'?button('Open Drive',()=>void Linking.openURL(file.webLink).catch(errors)):share(path+'/'+file.id,file.name)}{can(k,2)&&button('Delete',()=>remove(path+'/'+file.id,file.name))}</>)}</>}
 {(config.some(([key])=>key===k)||k==='smtp')&&<Administration {...{k,path,d,edit,refreshAll}}/>}
 </Screen>{form&&<Editor key={form.title} form={form} close={()=>edit(null)} refresh={refreshAll}/>}</>
}

