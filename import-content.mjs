import {readFile} from 'node:fs/promises';
import {extname,join} from 'node:path';
import {root,validName,isManagedFile,pages,validMedia} from './content.mjs';

export async function importInitialContent(store) {
  if(process.env.IMPORT_LOCAL_CONTENT!=='yes') return;
  await store.transaction(async(state,putUpload)=>{
    if(state.revision||state.seedImported) return;
    const snapshot=await readFile(join(root,'initial-content.json'),'utf8').catch(error=>{
      if(error.code!=='ENOENT') throw error;
      throw new Error('A fresh database needs the private initial-content.json when IMPORT_LOCAL_CONTENT=yes. Turn off the import to start with the bundled public pages.');
    });
    const source=JSON.parse(snapshot);
    const imported=new Set();
    function entries(input) {
      return Object.entries(input||{}).map(([name,value])=>{
        if(!validName(name)) throw new Error('Invalid file name in the CMS migration.');
        if(value===null||typeof value==='string') {
          if(!Object.hasOwn(pages,name)&&!(name.endsWith('.html')&&isManagedFile(name))) throw new Error('Invalid page in the CMS migration.');
        } else if(!name.startsWith('uploads/')||!isManagedFile(name)||typeof value?.bytes!=='string') throw new Error('Invalid media file in the CMS migration.');
        return [name,value];
      });
    }
    for(const [key,input] of [['live',source.live],['draft',source.draft]]) {
      const result={};
      for(const [name,value] of entries(input)) {
        if(value&&typeof value==='object'){
          if(!imported.has(name)){
            const bytes=Buffer.from(value.bytes,'base64');
            if(!validMedia(extname(name).toLowerCase(),bytes)) throw new Error('Invalid media content in the CMS migration.');
            await putUpload(name,bytes);
            imported.add(name);
          }
          result[name]={upload:true};
        } else result[name]=value;
      }
      state[key]=result;
    }
    state.revision=Number.isInteger(source.revision)?source.revision:1;
    state.published=source.published?source.published*1000:null;
    state.seedImported=true;
  });
}
