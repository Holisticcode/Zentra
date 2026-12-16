import {useState} from 'react';
import {View} from 'react-native';
import {Button, Card, Text} from './kit';
import {human} from './Editor';
import {useTheme} from './theme';

export function Report({data,title='',depth=0}:{data:unknown;title?:string;depth?:number}){
 const [expanded,toggle]=useState(depth<2);
 const [limit,more]=useState(15);
 const {c}=useTheme();
 if(data==null||data==='')return null;
 if(typeof data!=='object')return <View style={{flexDirection:'row',justifyContent:'space-between',gap:12}}><Text v="small" tone="ink3">{title}</Text><Text selectable style={{flexShrink:1}}>{typeof data==='boolean'?data?'Yes':'No':typeof data==='number'?data.toLocaleString():String(data)}</Text></View>;
 const list=Array.isArray(data);
 const fields=Object.entries(data).filter(([k,v])=>v!=null&&!/^(id|tenantId|color|path|token|password|.+Id|.+Enc)$/.test(k));
 if(!fields.length)return null;
 const label=title+(list?' ('+fields.length+')':'');
 const max=list?Math.max(0,...data.map(x=>Number(x?.count??x?.total??x?.leads??0))):0;
 return <View style={{gap:10}}>
 {depth>0&&<Button label={(expanded?'− ':'+ ')+label} kind="secondary" onPress={()=>toggle(!expanded)}/>}
 {expanded&&fields.slice(0,limit).map(([k,v])=>{
  if(!list)return <Report key={k} title={human(k)} data={v} depth={depth+1}/>;
  const value=Number(v?.count??v?.total??v?.leads??0);
  return <Card key={k} style={{gap:6}}>
   <Text v="h2">{String(v?.name??v?.title??v?.label??v?.stage??v?.campaign??v?.period??v?.day??Number(k)+1)}</Text>
   {max>0&&<View style={{height:5,borderRadius:4,width:(Math.max(0,value)/max*100)+'%' as `${number}%`,backgroundColor:c.brand}}/>}
   <Report data={v} depth={0}/>
  </Card>
 })}
 {expanded&&limit<fields.length&&<Button label="Show more" onPress={()=>more(limit+20)}/>}
 </View>
}

