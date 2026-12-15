import express from 'express';
import {promisify} from 'node:util';
import {scrypt,randomBytes,timingSafeEqual,createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import mime from 'mime-types';
import {zipSync} from 'fflate';
import * as content from './content.mjs';
import {openStore} from './store.mjs';
import {importInitialContent} from './import-content.mjs';

const port=Number(process.env.PORT||8780);
const origin=new URL(process.env.PUBLIC_ORIGIN||'http://127.0.0.1:'+port);
if(origin.pathname!=='/'||origin.search||origin.hash||origin.username||origin.password) throw new Error('PUBLIC_ORIGIN must be the base website URL.');
const hosted=origin.protocol==='https:';
if(!hosted&&(origin.protocol!=='http:'||!['127.0.0.1','localhost'].includes(origin.hostname))) throw new Error('Use HTTPS for a hosted editor.');
const store=await openStore();
await importInitialContent(store);
const app=express();
const derive=promisify(scrypt);
const hash=value=>createHash('sha256').update(value).digest('hex');
const expireAfter=8*60*60*1000;
const cookie='chiluwa_editor';
const invite=process.env.EDITOR_INVITE_TOKEN||'';
if(hosted&&invite&&invite.length<32) throw new Error('EDITOR_INVITE_TOKEN must be a random secret of at least 32 characters.');
const loginAttempts=new Map();
const attemptsWindow=15*60*1000;
const maxAttemptBuckets=2048;
let activeSignIns=0;
const cookieOptions={path:'/',httpOnly:true,sameSite:'strict',secure:hosted};
const own=(obj,key)=>Object.hasOwn(obj,key);
const baseFiles=new Set((await readdir(content.site,{recursive:true,withFileTypes:true})).filter(el=>el.isFile()).map(el=>join(el.parentPath,el.name).slice(content.site.length+1).replaceAll('\\','/')));
const policy=[
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' http: https:",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'"
].join('; ');

function error(status,message) {return Object.assign(new Error(message),{status});}
function cookieKey(req) {
  const value=/(?:^|;\s*)chiluwa_editor=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'')?.[1];
  return value?hash(value):null;
}
function session(req,state) {
  const key=cookieKey(req);
  return key&&state.sessions[key]>Date.now()?key:null;
}
function equal(a,b) {
  const first=Buffer.from(a), second=Buffer.from(b);
  return first.length===second.length&&timingSafeEqual(first,second);
}
function validInvite(state,value) {
  return Boolean(hosted&&invite&&typeof value==='string'&&value.length<=512&&
    !state.usedInviteDigests.includes(hash(invite))&&equal(hash(invite),hash(value)));
}
function attemptLimit(req,res,next) {
  const identity=req.ip||req.socket.remoteAddress;
  const now=Date.now();
  for(const [key,value] of loginAttempts) {
    if(value.until>now) break;
    loginAttempts.delete(key);
  }
  const route=req.route.path;
  const limit=route==='/api/invitation'?24:12;
  const key=route+'|'+identity;
  const attempt=loginAttempts.get(key)||{count:0,until:now+attemptsWindow};
  if(attempt.count>=limit||(!loginAttempts.has(key)&&loginAttempts.size>=maxAttemptBuckets)){
    res.set('Retry-After',String(Math.ceil((attempt.until-now)/1000)));
    return next(error(429,'Too many attempts. Try again in 15 minutes.'));
  }
  attempt.count++;
  loginAttempts.set(key,attempt);
  req.attemptKey=key;
  next();
}
async function signIn(req,res) {
  const password=req.body?.password;
  if(typeof password!=='string'||!password||password.length>200) throw error(400,'Enter your editor password.');
  if(activeSignIns>=2) {
    res.set('Retry-After','2');
    throw error(429,'The editor is busy. Try signing in again in a moment.');
  }
  activeSignIns++;
  try {
    const raw=await createSession(req.body,password);
    loginAttempts.delete(req.attemptKey);
    res.cookie(cookie,raw,{...cookieOptions,maxAge:expireAfter}).json({ok:true});
  } finally {
    activeSignIns--;
  }
}
async function createSession(body,password) {
  return store.transaction(async state=>{
    const invited=validInvite(state,body.invite);
    if(body.invite&&!invited) throw error(401,'This editor invitation is invalid or has already been used.');
    if(invited||(!hosted&&!state.account)){
      if(password.length<12) throw error(400,'Use a password of at least 12 characters.');
      const salt=randomBytes(16).toString('hex');
      const digest=(await derive(password,salt,64)).toString('hex');
      state.account={salt,digest};
      state.sessions={};
      if(invited) state.usedInviteDigests.push(hash(invite));
    } else {
      if(!state.account) throw error(401,'Open the editor invitation from the site administrator.');
      const digest=(await derive(password,state.account.salt,64)).toString('hex');
      if(!equal(digest,state.account.digest)) throw error(401,'That password did not match.');
    }
    const now=Date.now();
    const sessions=Object.entries(state.sessions).filter(([,expires])=>expires>now).sort((a,b)=>b[1]-a[1]);
    state.sessions=Object.fromEntries(sessions.slice(0,23));
    const value=randomBytes(32).toString('hex');
    state.sessions[hash(value)]=now+expireAfter;
    return value;
  });
}

app.disable('x-powered-by');
app.set('trust proxy',hosted?1:false);
app.use((req,res,next)=>{
  res.set({
    'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff',
    'X-Frame-Options':'DENY',
    'Referrer-Policy':'no-referrer',
    'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
  });
  if(req.headers.host!==origin.host) return res.status(403).json({error:'Open the editor at the configured website address.'});
  if(hosted) res.set('Strict-Transport-Security','max-age=31536000');
  next();
});
app.use('/api',(req,res,next)=>{
  if(req.method==='POST'&&(req.get('Origin')!==origin.origin||!req.is('application/json'))) return next(error(403,'Open the editor directly and try again.'));
  next();
});
app.get(['/editor','/editor/','/editor/sign-in'],async(req,res)=>{
  const atSignIn=req.path==='/editor/sign-in';
  const signedIn=session(req,await store.read());
  if(!atSignIn&&!signedIn) return res.redirect(303,'/editor/sign-in');
  if(atSignIn&&signedIn) return res.redirect(303,'/editor/');
  res.set('Content-Security-Policy',"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'").sendFile(join(content.root,'editor','index.html'),{cacheControl:false});
});
for(const file of ['app.js','style.css']) app.get('/editor/'+file,(_,res)=>res.sendFile(join(content.root,'editor',file)));

app.get('/api/session',async(req,res)=>{
  const state=await store.read();
  res.json({authenticated:Boolean(session(req,state)),setup:!hosted&&!state.account});
});
const signInBody=express.json({limit:'8kb',inflate:false});
app.post('/api/invitation',attemptLimit,signInBody,async(req,res)=>{
  const state=await store.read();
  res.json({authenticated:false,setup:validInvite(state,req.body?.invite)});
});
app.post('/api/login',attemptLimit,signInBody,signIn);

app.use('/api',async(req,res,next)=>{
  const state=await store.read();
  req.editorSession=session(req,state);
  if(!req.editorSession) return next(error(401,'Sign in to open the editor or preview.'));
  req.editorState=state;
  next();
});
app.post('/api/logout',async(req,res)=>{
  await store.transaction(async state=>{delete state.sessions[req.editorSession];});
  res.clearCookie(cookie,cookieOptions).json({ok:true});
});
app.get('/api/content',(req,res)=>{
  const state=req.editorState, files=state.draft, {mode,page}=req.query;
  let items=[];
  if(mode==='books') items=content.bookRecords(files);
  else if(mode==='papers') items=content.paperRecords(files);
  else if(mode==='articles') items=content.articleRecords(files);
  else if(mode==='links') items=content.siteLinks(files);
  else if(mode==='page') items=content.pageFields(files,page).groups;
  res.json({items,pages:content.pages,themes:content.themes,revision:state.revision,pending:JSON.stringify(files)!==JSON.stringify(state.live)});
});

const updates={page:content.updatePage,article:content.updateArticle,book:content.updateBook,paper:content.updatePaper,links:content.updateLinks};
for(const action of [...Object.keys(updates),'upload','publish','discard']){
  const parseBody=express.json({limit:action==='upload'?'14mb':'1mb',inflate:false});
  app.post('/api/'+action,parseBody,async(req,res)=>{
    const data=req.body;
    if(!data||typeof data!=='object'||Array.isArray(data)) throw error(400,'Check the fields and try again.');
    const result=await store.transaction(async(state,writeUpload)=>{
      if(!session(req,state)) throw error(401,'Sign in again to continue.');
      if(state.revision!==data.revision) throw error(409,'The draft changed in another tab. Reopen it before saving again.');
      let url;
      if(action==='upload'){
        const file=content.decodeUpload(data);
        await writeUpload(file.path,file.raw);
        state.draft[file.path]={upload:true};
        url=file.path;
      } else if(action==='publish'){
        content.checkLinks(state.draft);
        state.live=state.draft;
        state.published=Date.now();
      } else if(action==='discard') state.draft=state.live;
      else updates[action](state.draft,data);
      state.revision++;
      return {url,revision:state.revision,pending:JSON.stringify(state.draft)!==JSON.stringify(state.live)};
    });
    res.json(result);
  });
}
async function siteFile(files,name) {
  if(own(files,name)) {
    const entry=files[name];
    if(entry===null) return null;
    return entry?.upload?await store.upload(name):Buffer.from(entry,'utf8');
  }
  if(!baseFiles.has(name)) return null;
  return readFile(join(content.site,name));
}
app.get('/api/export',async(req,res)=>{
  const files=req.editorState.live;
  const exports=Object.create(null);
  for(const name of new Set([...baseFiles,...Object.keys(files)])){
    const bytes=await siteFile(files,name);
    if(bytes!==null) exports[name]=new Uint8Array(bytes);
  }
  res.attachment('iechiluwa-site.zip').send(Buffer.from(zipSync(exports,{level:0})));
});
app.use('/api',(_,res)=>res.status(404).json({error:'Action unavailable.'}));
app.get(/.*/,async(req,res)=>{
  const preview=req.path.startsWith('/preview/');
  const name=decodeURIComponent(preview?req.path.slice(9):req.path.slice(1))||'index.html';
  if(!content.validName(name)||(!baseFiles.has(name)&&!content.isManagedFile(name))) throw error(404,'Page unavailable.');
  const state=await store.read();
  if(preview&&!session(req,state)) throw error(401,'Sign in to view the draft.');
  const file=await siteFile(preview?state.draft:state.live,name);
  if(file===null) throw error(404,'Page unavailable.');
  if(name.endsWith('.html')) res.set('Content-Security-Policy',policy);
  res.type(mime.lookup(name)||'application/octet-stream').send(file);
});
app.use((err,req,res,next)=>{
  if(res.headersSent) return next(err);
  if(err.status>=500||err.code?.startsWith('ER_')||['ENOENT','ECONNREFUSED','ETIMEDOUT','PROTOCOL_CONNECTION_LOST'].includes(err.code)){
    console.error(err.code||err.name);
    return res.status(500).json({error:'The editor could not complete that action. Try again or contact the site administrator.'});
  }
  const status=err.status||400;
  if(err.type==='entity.parse.failed'||err instanceof URIError) return res.status(400).json({error:'The request could not be read.'});
  res.status(status).json({error:status===413?'This file or request is too large.':err.message});
});
export default app;
