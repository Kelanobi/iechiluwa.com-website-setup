'use strict';

const $ = selector => document.querySelector(selector);
const editor = $('#editor');
const pagesMenu = $('#page-menu');
let revision = 0;
let pending = false;
let pages = {};
let themes = {};
let view = { mode:'overview' };
let accountRole;
const invitation=new URLSearchParams(window.location.hash.slice(1)).get('invite')||'';
if(invitation) history.replaceState(null,'',window.location.pathname+window.location.search);

function element(tag,text,attributes={}) {
  const node=document.createElement(tag);
  if (text!==null) node.textContent=text;
  for (const [key,value] of Object.entries(attributes)) node.setAttribute(key,value);
  return node;
}
function button(label,action,style='') {
  const node=element('button',label,{ type:'button',class:style });
  node.addEventListener('click',action);
  return node;
}
function link(label,href) {
  return element('a',label,{ href,target:'_blank',rel:'noopener' });
}
function notify(text,error=false) {
  const status=$('#status');
  status.textContent=text;
  status.classList.toggle('error',error);
  status.hidden=false;
  status.focus({preventScroll:true});
}
function setState(data) {
  if (Number.isInteger(data.revision)) revision=data.revision;
  if (typeof data.pending==='boolean') pending=data.pending;
  $('#draft-status').textContent=pending ? 'Draft changes' : 'Up to date';
  $('#publish').disabled=!pending;
}
async function request(path,payload) {
  const options=payload===undefined ? {} : {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,revision})
  };
  const response=await fetch('/api/'+path,options);
  const data=await response.json();
  if (!response.ok) throw new Error(data.error);
  setState(data);
  return data;
}
function guarded(fn) {
  return async (...args)=>{
    try { await fn(...args); } catch(error) { notify(error.message,true); }
  };
}
function showTitle(title,extras=[]) {
  const row=element('div',null,{class:'title-row'});
  row.append(element('h1',title),...extras);
  editor.replaceChildren(row);
}
function makeField(field) {
  const wrapper=element('div',null,{class:'field'});
  const id='input-'+crypto.randomUUID();
  const label=element('label',field.label,{for:id});
  let input;
  if (field.kind==='long') {
    input=element('textarea',field.value ?? '',{id,rows:field.rows??3});
    if(field.rows>6) input.classList.add('article-body');
  } else if (field.choices) {
    input=element('select',null,{id});
    for (const [value,text] of Object.entries(field.choices)) input.add(new Option(text,value));
    input.value=field.value??Object.keys(field.choices)[0];
  } else {
    input=element('input',null,{id,type:field.kind==='check'?'checkbox':field.kind==='email'?'email':'text'});
    if (field.kind==='check') {
      input.checked=Boolean(field.value);
      label.classList.add('check');
      label.prepend(input);
    } else input.value=field.value??'';
  }
  if(field.required) input.required=true;
  wrapper.append(label);
  if(field.kind!=='check') wrapper.append(input);
  if(field.hint) wrapper.append(element('small',field.hint,{class:'hint'}));
  let upload;
  if (['image','pdf'].includes(field.kind)) {
    upload=element('input',null,{type:'file','aria-label':'Upload '+field.label,accept:field.kind==='pdf'?'.pdf':'.jpg,.jpeg,.png,.webp,.gif'});
    wrapper.append(upload);
  }
  return { wrapper,input,upload,field };
}
async function valueOf(control) {
  const file=control.upload?.files[0];
  if(file) {
    if(file.size>10*1024*1024) throw new Error('Choose a file up to 10 MB.');
    const content=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result.split(',')[1]);
      reader.onerror=reject;
      reader.readAsDataURL(file);
    });
    const saved=await request('upload',{name:file.name,content});
    control.input.value=saved.url;
    control.upload.value='';
  }
  return control.field.kind==='check'?control.input.checked:control.input.value;
}
function makeForm(fields,onSave,extras=[]) {
  const form=element('form',null);
  const controls=fields.map(makeField);
  const bar=element('div',null,{class:'actions'});
  const save=element('button','Save draft',{type:'submit',class:'primary'});
  bar.append(save,...extras);
  const groups=new Map();
  for (const control of controls) {
    const {group,groupLabel}=control.field;
    if (!group) {
      form.append(control.wrapper);
      continue;
    }
    if (!groups.has(group)) {
      const details=element('details',null,{class:'email-options'});
      details.append(element('summary',groupLabel));
      groups.set(group,details);
      form.append(details);
    }
    groups.get(group).append(control.wrapper);
  }
  form.append(bar);
  form.addEventListener('submit',guarded(async event=>{
    event.preventDefault();
    save.disabled=true;
    try {
      const values={};
      for (const control of controls) {
        if(control.field.changedOnly && control.input.value===control.field.value && !control.upload?.files.length) continue;
        values[control.field.id]=await valueOf(control);
      }
      await onSave(values);
    } finally { save.disabled=false; }
  }));
  return form;
}
function updateMenu() {
  const value=view.mode==='page'?view.page:view.mode==='links'?'links':'overview';
  $('#website-section').value=value;
  for (const control of document.querySelectorAll('.nav-button')) {
    const [mode,name]=control.dataset.view.split(':');
    control.setAttribute('aria-current',String(mode===view.mode && (!name || name===view.page)));
  }
}
function quickTiles(specs) {
  const tiles=element('div',null,{class:'tiles'});
  for (const [label,action] of specs) tiles.append(button(label,guarded(action),'tile'));
  return tiles;
}
async function openView(mode='overview',name='',options={}) {
  view={mode,page:name};
  const params=new URLSearchParams({mode,page:name});
  const data=await request('content?'+params);
  pages=data.pages;
  themes=data.themes;
  updateMenu();
  $('#preview').href='/preview/'+(name||({books:'publications.html',papers:'publications.html',articles:'articles.html'}[mode])||'index.html');
  if(mode==='overview') {
    showTitle('What would you like to change?');
    editor.append(quickTiles([
      ['Add an article',()=>openView('articles','',{add:true})],
      ['Add a book',()=>openView('books','',{add:true})],
      ['Add a publication',()=>openView('papers','',{add:true})],
      ['Upload a new CV',()=>openView('page','contact.html',{section:'cv'})],
      ['Update current research',()=>openView('page','research.html',{section:'womens-movements'})],
      ['Edit institutional roles',()=>openView('page','teaching.html',{section:'institutional-roles'})]
    ]));
    const admin=element('div',null,{class:'actions'});
    if(accountRole==='admin') admin.append(button('Manage editor access',guarded(showAccess),'secondary'));
    admin.append(link('Download published website','/api/export'),
      button('Discard unpublished changes',guarded(async()=>{
        if(confirm('Discard all unpublished changes?')){
          await request('discard',{});
          await openView();
          notify('Draft reset to the published website.');
        }
      }),'plain'));
    editor.append(admin);
  } else if(mode==='page') {
    renderPage(name,data.items,options);
  } else if(mode==='links') {
    renderLinks(data.items);
  } else {
    renderRecords(mode,data.items,options);
  }
}
async function showAccess() {
  const access=await request('access');
  showTitle('Manage editor access',[button('Back to overview',guarded(()=>openView()))]);
  const card=element('section',null,{class:'card'});
  const status=access.editorActive?'Editor account active.':'The editor account has not been set up yet.';
  card.append(element('p',status));
  if(access.invitationExpires) card.append(element('p','A setup link is valid until '+new Date(access.invitationExpires).toLocaleString()+'.'));
  const actions=element('div',null,{class:'actions'});
  actions.append(button(access.editorActive?'Create password reset link':'Create invitation',guarded(async()=>{
    const delivery=await request('access/invite',{});
    await showAccess();
    const field=makeField({label:'Private invitation link',kind:'short',value:delivery.url});
    field.input.readOnly=true;
    editor.lastElementChild.append(field.wrapper,button('Copy link',guarded(async()=>{
      await navigator.clipboard.writeText(delivery.url);
      notify('Invitation link copied.');
    }),'secondary'));
    field.input.focus();
    field.input.select();
  }),'primary'));
  if(access.invitationExpires) actions.append(button('Cancel invitation',guarded(async()=>{
    await request('access/cancel',{});
    await showAccess();
  }),'plain'));
  if(access.editorActive) actions.append(button('Remove editor access',guarded(async()=>{
    if(!confirm('Remove the editor account and sign it out on all devices?')) return;
    await request('access/remove',{});
    await showAccess();
  }),'danger'));
  card.append(actions);
  editor.append(card);
}
function renderPage(name,groups,{section}={}) {
  showTitle(pages[name],[button('Add a section',guarded(()=>entryForm(name,null)))]);
  if(name==='articles.html'||name==='publications.html'||name==='index.html'){
    const links=[];
    if(name==='articles.html') links.push(['Manage articles',()=>openView('articles')]);
    if(name==='index.html'||name==='publications.html') links.push(['Manage books and featured flyers',()=>openView('books')]);
    if(name==='publications.html') links.push(['Manage journal articles and chapters',()=>openView('papers')]);
    editor.append(quickTiles(links));
  }
  const stack=element('div',null,{class:'stack'});
  for (const group of groups) {
    const panel=element('details',null,{class:'card'});
    panel.open=Boolean(section && group.anchor===section);
    panel.append(element('summary',group.title));
    const destination='/preview/'+name+(group.anchor?'#'+group.anchor:'');
    const tools=element('div',null,{class:'actions'});
    tools.append(link('Preview this section',destination));
    if(group.anchor) {
      tools.append(button('Add to this section',guarded(()=>entryForm(name,group.anchor))));
      const removable=group.fields.filter(f=>['Paragraph','List entry'].includes(f.label));
      if(removable.length) tools.append(button('Remove an entry',guarded(()=>removeEntryForm(name,group.anchor,removable)),'plain'));
    }
    panel.append(tools,makeForm(group.fields.map(field=>({...field,changedOnly:true})),async values=>{
      await request('page',{page:name,action:'fields',values});
      await openView('page',name,{section:group.anchor});
      notify('Draft saved. Open the preview to check the change.');
    }));
    stack.append(panel);
  }
  editor.append(stack);
}
function entryForm(name,anchor) {
  showTitle(anchor?'Add to '+pages[name]:'Add a section',[button('Back',guarded(()=>openView('page',name,{section:anchor})))]);
  const box=element('div',null,{class:'card'});
  const fields=[{id:'title',label:anchor?'Subheading (optional)':'Section heading',required:!anchor},
    {id:'text',label:'Text',kind:'long',required:true,hint:'Use a blank line between paragraphs.'}];
  if(anchor) fields.push({id:'label',label:'Link label (optional)'},{id:'url',label:'Link destination (optional)'});
  box.append(makeForm(fields,async item=>{
    await request('page',{page:name,action:anchor?'add-entry':'add-section',anchor,item});
    await openView('page',name,{section:anchor});
    notify('Added to the draft.');
  }));
  editor.append(box);
}
function removeEntryForm(name,anchor,entries) {
  showTitle('Remove an entry',[button('Back',guarded(()=>openView('page',name,{section:anchor})))]);
  const box=element('div',null,{class:'card'});
  for(const entry of entries){
    const row=element('div',null,{class:'record'});
    row.append(element('span',entry.value),button('Remove',guarded(async()=>{
      if(!confirm('Remove this entry from the draft?')) return;
      await request('page',{page:name,action:'remove-entry',anchor,item:{field:entry.id}});
      await openView('page',name,{section:anchor});
      notify('Removed from the draft.');
    }),'danger'));
    box.append(row);
  }
  editor.append(box);
}
const records={
  articles:{title:'Articles',add:'Add an article',singular:'article',endpoint:'article',fields:[
    {id:'title',label:'Title',required:true},
    {id:'topic',label:'Topic',required:true},
    {id:'summary',label:'Summary',kind:'long',required:true,hint:'Shown on the article card and at the top of the article.'},
    {id:'body',label:'Article text',kind:'long',rows:12,required:true,hint:'Use a blank line between paragraphs.'},
    {id:'sample',label:'Label this as a sample',kind:'check'}
  ]},
  books:{title:'Books',add:'Add a book',singular:'book',endpoint:'book',fields:[
    {id:'title',label:'Book title',required:true},
    {id:'publisher',label:'Publisher',required:true},
    {id:'credit',label:'Author or editor credit'},
    {id:'summary',label:'Description',kind:'long'},
    {id:'url',label:'Publisher website'},
    {id:'cover',label:'Book cover',kind:'image',hint:'Shown in the Publications catalogue.'},
    {id:'flyer',label:'Publication flyer',kind:'image',hint:'Opens when readers click the cover or homepage card.'},
    {id:'featured',label:'Show the flyer on the homepage',kind:'check'},
    {id:'theme',label:'Research theme',choices:'themes'},
    {id:'citation',label:'Copyable citation',kind:'long'}
  ]},
  papers:{title:'Journal articles and chapters',add:'Add a publication',singular:'publication',endpoint:'paper',fields:[
    {id:'citation',label:'Full citation',kind:'long',required:true},
    {id:'url',label:'Article or chapter link'},
    {id:'section',label:'Catalogue section',choices:{'conflict-resistance':'Conflict and resistance','online-deception':'Online deception','media-identity':'Media and identity','digital-religion':'Digital religion'}},
    {id:'theme',label:'Research theme',choices:'themes'}
  ]}
};
function renderRecords(mode,items,{add=false,item=null}={}) {
  const config=records[mode];
  if(add||item){
    const current=item||{};
    showTitle(add?config.add:'Edit '+config.singular,[button('Back',guarded(()=>openView(mode)))]);
    const fields=config.fields.map(field=>({...field,value:current[field.id],choices:field.choices==='themes'?themes:field.choices}));
    const box=element('div',null,{class:'card'});
    const extras=item?[button('Remove',guarded(async()=>{
      if(!confirm('Remove this '+config.singular+' from the draft?')) return;
      await request(config.endpoint,{id:item.id,delete:true});
      await openView(mode);
      notify('Removed from the draft.');
    }),'danger')]:[];
    box.append(makeForm(fields,async values=>{
      await request(config.endpoint,{...values,id:current.id});
      await openView(mode);
      notify('Draft saved. Open the preview to check the change.');
    },extras));
    editor.append(box);
    return;
  }
  showTitle(config.title,[button(config.add,()=>renderRecords(mode,items,{add:true}),'primary')]);
  const list=element('div',null,{class:'card'});
  for (const record of items) {
    const row=element('div',null,{class:'record'});
    const title=element('div',null);
    title.append(element('strong',record.title||record.citation));
    const label=record.sample?'Sample':record.featured?'Featured on homepage':record.topic||record.publisher;
    if(label) title.append(element('small',label));
    row.append(title,button('Edit',()=>renderRecords(mode,items,{item:record})));
    list.append(row);
  }
  if(!items.length) list.append(element('p','No entries yet.'));
  editor.append(list);
}
function renderLinks(data) {
  showTitle('Website details & links');
  const form=element('form',null,{class:'stack'});
  const sections={};
  const identity=element('section',null,{class:'card'});
  identity.append(element('h2','Website details'));
  const identityFields=[
    makeField({id:'name',label:'Website name',value:data.identity.name,required:true,hint:'Shown in the header and footer.'}),
    makeField({id:'tagline',label:'Footer tagline',value:data.identity.tagline}),
    makeField({id:'primary',label:'Main enquiry email',value:data.identity.primary,required:true,hint:'Updates matching email links across the website.'}),
    makeField({id:'secondary',label:'Second email',value:data.identity.secondary})
  ];
  identity.append(...identityFields.map(field=>field.wrapper));
  form.append(identity);
  for(const [key,label] of [['menu','Main menu'],['profiles','Footer profiles']]){
    const card=element('section',null,{class:'card'});
    const list=element('div',null);
    const renderRow=(row={})=>{
      const fields=[
        makeField({label:'Label',value:row.label,required:true}),
        makeField({label:'Destination',value:row.href,required:true})
      ];
      if(key==='profiles') fields.push(makeField({label:'Icon letters',value:row.mark}));
      const line=element('div',null,{class:'link-row'});
      line.append(...fields.map(f=>f.wrapper),button('Remove',()=>line.remove(),'danger'));
      line.read=()=>({label:fields[0].input.value,href:fields[1].input.value,mark:fields[2]?.input.value||''});
      list.append(line);
    };
    data[key].forEach(renderRow);
    card.append(element('h2',label),list,button('Add link',()=>renderRow()));
    sections[key]=list;
    form.append(card);
  }
  form.append(element('button','Save draft',{type:'submit',class:'primary'}));
  form.addEventListener('submit',guarded(async event=>{
    event.preventDefault();
    const items=Object.fromEntries(Object.entries(sections).map(([key,list])=>[key,[...list.children].map(row=>row.read())]));
    items.identity=Object.fromEntries(identityFields.map(field=>[field.field.id,field.input.value]));
    await request('links',items);
    notify('Menu and profile links saved to the draft.');
  }));
  editor.append(form);
}
function initMenu() {
  $('#dashboard').dataset.view='overview';
  $('#dashboard').onclick=guarded(()=>openView());
  $('#links').dataset.view='links';
  $('#links').onclick=guarded(()=>openView('links'));
  pagesMenu.replaceChildren();
  const mobile=$('#website-section');
  mobile.replaceChildren(new Option('Overview','overview'),...Object.entries(pages).map(([name,label])=>new Option(label,name)),new Option('Website details & links','links'));
  mobile.onchange=guarded(()=>mobile.value==='overview'?openView():mobile.value==='links'?openView('links'):openView('page',mobile.value));
  for(const [name,label] of Object.entries(pages)) {
    const control=button(label,guarded(()=>openView('page',name)),'nav-button');
    control.dataset.view='page:'+name;
    pagesMenu.append(control);
  }
}
async function start() {
  const session=await (invitation?request('invitation',{invite:invitation}):request('session'));
  $('#signin').hidden=session.authenticated;
  $('#workspace').hidden=!session.authenticated;
  $('#logout').hidden=!session.authenticated;
  if(session.authenticated) {
    accountRole=session.role;
    $('#account-type').hidden=false;
    $('#account-type').textContent=accountRole==='admin'?'Administrator':'Editor';
    const data=await request('content');
    pages=data.pages;
    initMenu();
    await openView();
  } else {
    $('#role-field').hidden=Boolean(invitation)||session.setup;
    $('#signin-title').textContent=session.setup?'Set your editor password':'Sign in';
    $('#signin-button').textContent=session.setup?'Create password':'Sign in';
    $('#password').autocomplete=session.setup?'new-password':'current-password';
    $('#password').minLength=session.setup?12:0;
    if(invitation&&!session.setup){
      $('#login-form').hidden=true;
      notify('This invitation is invalid, expired or already used.',true);
      $('#signin').append(link('Open regular sign-in','/editor/sign-in'));
    }
  }
}
$('#login-form').addEventListener('submit',guarded(async event=>{
  event.preventDefault();
  await request('login',{password:$('#password').value,role:$('#role').value,invite:invitation});
  $('#password').value='';
  window.location.replace('/editor/');
}));
$('#logout').addEventListener('click',guarded(async()=>{
  await request('logout',{});
  window.location.replace('/editor/sign-in');
}));
window.addEventListener('pageshow',guarded(async event=>{
  if(!event.persisted) return;
  const session=await (invitation?request('invitation',{invite:invitation}):request('session'));
  if(!session.authenticated && window.location.pathname!=='/editor/sign-in'){
    window.location.replace('/editor/sign-in');
  }
}));
$('#publish').addEventListener('click',guarded(async()=>{
  await request('publish',{});
  const live=$('#preview').getAttribute('href').replace('/preview/','/');
  notify(window.location.protocol==='https:'?'Published to the website. ':'Published to the local website. ');
  $('#status').append(link('View on website',live));
}));
guarded(start)();
