import {mkdir,readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import mysql from 'mysql2/promise';
import {root} from './content.mjs';

const initial = () => ({revision:0,live:{},draft:{},published:null,account:null,sessions:{},usedInviteDigests:[]});
const chunkSize=512*1024;
// Keep MySQL JSON writes compatible with databases whose existing tables use latin1.
const databaseJson=value=>JSON.stringify(value).replace(/[^\x00-\x7f]/g,char=>'\\u'+char.charCodeAt(0).toString(16).padStart(4,'0'));

class LocalStore {
  constructor(directory) {
    this.directory=directory;
    this.file=join(directory,'state.json');
    this.queue=Promise.resolve();
  }
  async init() {await mkdir(join(this.directory,'uploads'),{recursive:true});}
  async read(){
    try{return JSON.parse(await readFile(this.file,'utf8'));}
    catch(error){if(error.code!=='ENOENT') throw error; return initial();}
  }
  async transaction(action) {
    const execute=async()=>{
      const state=await this.read();
      const staged=[];
      const result=await action(state,async(file,buffer)=>{
        const path=join(this.directory,file);
        await writeFile(path,buffer,{flag:'wx'});
        staged.push(path);
      });
      const temporary=join(this.directory,randomUUID()+'.tmp');
      try{
        await writeFile(temporary,JSON.stringify(state),{flag:'wx',mode:0o600});
        await rename(temporary,this.file);
      }catch(error){
        await Promise.allSettled([unlink(temporary),...staged.map(path=>unlink(path))]);
        throw error;
      }
      return result;
    };
    const result=this.queue.then(execute);
    this.queue=result.catch(()=>{});
    return result;
  }
  async upload(name){return readFile(join(this.directory,name));}
}

class MySqlStore {
  constructor(config) {this.pool=mysql.createPool({...config,connectionLimit:4,charset:'utf8mb4'});}
  async init() {
    await this.pool.query('CREATE TABLE IF NOT EXISTS chiluwa_state (id TINYINT PRIMARY KEY, contents LONGTEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4');
    await this.pool.query('CREATE TABLE IF NOT EXISTS chiluwa_upload (name VARCHAR(150) NOT NULL, part INT NOT NULL, content MEDIUMBLOB NOT NULL, PRIMARY KEY(name, part)) ENGINE=InnoDB');
    await this.pool.execute('INSERT IGNORE INTO chiluwa_state(id,contents) VALUES(1,?)',[databaseJson(initial())]);
  }
  async read(){
    const [rows]=await this.pool.query('SELECT contents FROM chiluwa_state WHERE id=1');
    return JSON.parse(rows[0].contents);
  }
  async transaction(action){
    const conn=await this.pool.getConnection();
    try{
      await conn.beginTransaction();
      const [rows]=await conn.query('SELECT contents FROM chiluwa_state WHERE id=1 FOR UPDATE');
      const state=JSON.parse(rows[0].contents);
      const result=await action(state,async(name,buffer)=>{
        for(let offset=0,part=0;offset<buffer.length;offset+=chunkSize,part++){
          await conn.execute('INSERT INTO chiluwa_upload(name,part,content) VALUES(?,?,?)',[name,part,buffer.subarray(offset,offset+chunkSize)]);
        }
      });
      await conn.execute('UPDATE chiluwa_state SET contents=? WHERE id=1',[databaseJson(state)]);
      await conn.commit();
      return result;
    }catch(error){
      await conn.rollback();
      throw error;
    }finally{conn.release();}
  }
  async upload(name) {
    const [rows]=await this.pool.execute('SELECT content FROM chiluwa_upload WHERE name=? ORDER BY part ASC',[name]);
    if(!rows.length) throw Object.assign(new Error('File unavailable.'),{code:'ENOENT'});
    return Buffer.concat(rows.map(row=>row.content));
  }
}

export async function openStore(env=process.env) {
  let store;
  if(env.DB_NAME&&env.DB_USER&&env.DB_PASSWORD) {
    store=new MySqlStore({host:env.DB_HOST||'127.0.0.1',port:Number(env.DB_PORT||3306),database:env.DB_NAME,user:env.DB_USER,password:env.DB_PASSWORD});
  } else {
    if(env.PUBLIC_ORIGIN && new URL(env.PUBLIC_ORIGIN).protocol==='https:') throw new Error('Set DB_NAME, DB_USER and DB_PASSWORD for hosted use.');
    store=new LocalStore(resolve(env.CHILUWA_DATA||join(root,'.data')));
  }
  await store.init();
  return store;
}
