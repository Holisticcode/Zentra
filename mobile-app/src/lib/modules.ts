import {router} from 'expo-router';
import type {IconName} from '@/ui/Icon';
import {SERVER_EXTRAS} from './api';
/** The website shows these but has no API for them. */
const shown=([key]:string[])=>SERVER_EXTRAS||!['insights','log'].includes(key);
const allModules: [string,string,IconName,string][] = [
 ['dashboard','Dashboard','home','Overview'],['insights','Insights','trend','Overview'],['forecasts','Forecasts','flag','Overview'],['reports','Reports','list','Overview'],
 ['pipeline','Pipeline','trend','Sales'],['followups','Follow-ups','alarm','Sales'],['calls','Calls','call','Sales'],['campaigns','Campaigns','flag','Sales'],['email','Email','mail','Sales'],['documents','Documents','folder','Sales'],
 ['projects','Projects','folder','Work'],['planner','Planner','calendar','Work'],['messages','Messages','chat','Work'],['team','Team dashboard','person','Work'],['calendar','Events','today','Work']
];
export const modules=allModules.filter(m=>shown(m));
export function open(module:string,id='',title=''){
 // These have screens of their own. The rest share the workspace screen.
 if(module==='pipeline')return router.push('/pipeline');
 if(module==='messages')return id?router.push({pathname:'/chat/[id]',params:{id,title}}):router.push('/messages');
 if(module==='planner'&&id)return router.push({pathname:'/plan/[id]',params:{id,title}});
 router.push({pathname:'/workspace',params:{module,id,title}});
}
export const config = [
 ['workspace','Workspace','cfg_company'],['members','Team members','cfg_employees'],['roles','Roles','cfg_roles'],['master','Master data','cfg_master'],['templates','Email templates','cfg_emails'],['integrations','Integrations','cfg_integrations'],['keys','API keys','cfg_api'],['data','Data','data'],['import','Import leads','cfg_leadimport'],['log','Activity log','cfg_log'],['backups','Backups','cfg_backups'],['companies','Companies','__owner']
].filter(shown);

