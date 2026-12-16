import * as Picker from 'expo-document-picker';
import * as Files from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import {apiConfig} from './api';

export async function upload<T>(path:string,fields:Record<string,string>={},onPick?:(name:string)=>void){
 const authorization=apiConfig.authorization;
 const pick=await Picker.getDocumentAsync({copyToCacheDirectory:true});
 if(pick.canceled||authorization!==apiConfig.authorization)return;
 const file=pick.assets[0];
 onPick?.(file.name);
 // The upload sends the name the file has on the phone, and a picked file is kept under a random one, so give it its own name back.
 const folder=Files.cacheDirectory+'upload-'+Date.now()+'/';
 const ending=/\.[^.]{1,10}$/.exec(file.name)?.[0]??'';
 const name=file.name.slice(0,file.name.length-ending.length).replace(/[\\/:*?"<>|\r\n]/g,'_').slice(0,60)+ending;
 const uri=folder+encodeURIComponent(name);
 try{
  await Files.makeDirectoryAsync(folder);
  await Files.copyAsync({from:file.uri,to:uri});
  const r=await Files.uploadAsync(apiConfig.server+path,uri,{headers:{Authorization:authorization,'X-Zentra-App':'1'},uploadType:Files.FileSystemUploadType.MULTIPART,fieldName:'file',mimeType:file.mimeType,parameters:fields});
  if(authorization!==apiConfig.authorization)return;
  const body=JSON.parse(r.body);
  if(r.status>=400)throw Error(body.error||'Upload failed');
  return body as T;
 }finally{await Files.deleteAsync(folder,{idempotent:true});if(Files.cacheDirectory&&file.uri.startsWith(Files.cacheDirectory))await Files.deleteAsync(file.uri,{idempotent:true})}
}
export async function shareFile(path:string,name:string,content?:string){
 if(!Files.cacheDirectory||!await Sharing.isAvailableAsync())throw Error('Sharing unavailable');
 const uri=Files.cacheDirectory+Date.now()+'-'+name.replace(/[^a-zA-Z0-9_.-]/g,'_').slice(-110);
 const authorization=apiConfig.authorization;
 try{
  if(content!==undefined)await Files.writeAsStringAsync(uri,content);
  else{
   const r=await Files.downloadAsync(apiConfig.server+path,uri,{headers:{Authorization:authorization,'X-Zentra-App':'1'}});
   if(r.status!==200)throw Error('Download failed. Check access and retry.');
  }
  if(authorization===apiConfig.authorization)await Sharing.shareAsync(uri);
 }finally{await Files.deleteAsync(uri,{idempotent:true})}
}
/** An image from the phone as a data URL (how Zentra stores a company logo), or undefined if cancelled. */
export async function pickImage(maxBytes:number){
 const pick=await Picker.getDocumentAsync({copyToCacheDirectory:true,type:['image/png','image/jpeg','image/webp','image/svg+xml']});
 if(pick.canceled)return;
 const file=pick.assets[0];
 const large=()=>Error('That image is too large. Choose one under '+Math.round(maxBytes/1024)+' KB.');
 try{
  if((file.size??0)>maxBytes)throw large();
  const body=await Files.readAsStringAsync(file.uri,{encoding:Files.EncodingType.Base64});
  if(body.length*0.75>maxBytes)throw large();
  return 'data:'+(file.mimeType??'image/png')+';base64,'+body;
 }finally{if(Files.cacheDirectory&&file.uri.startsWith(Files.cacheDirectory))await Files.deleteAsync(file.uri,{idempotent:true})}
}
