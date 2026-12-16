import {readFileSync, existsSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join, dirname, extname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {load} from 'cheerio';

export const root = dirname(fileURLToPath(import.meta.url));
export const site = join(root, 'site');
export const pages = {'index.html':'Home','about.html':'About','research.html':'Research','consultancy.html':'Consultancy','publications.html':'Publications','articles.html':'Blog','teaching.html':'Teaching & Leadership','contact.html':'Contact'};
export const themes = {'media-conflict':'Media and conflict','womens-advocacy':'Women’s advocacy','digital-religion':'Digital religion','online-deception':'Online deception',identity:'Society and identity'};
const knownSections = ['conflict-resistance','online-deception','media-identity','digital-religion'];
const own = (record,key) => Object.hasOwn(record,key);
const fallbackHtml = readdirSync(site).filter(name => name.endsWith('.html'));
const text = (value, limit=35000) => {
  if (typeof value !== 'string' || value.length > limit) throw new Error('Check the length of your text and try again.');
  return value;
};
export function validName(name) {
  return typeof name==='string' && name.length<=240 && /^[a-z0-9][a-z0-9_./-]*$/i.test(name) && name.split('/').every(part=>part && part!=='.' && part!=='..');
}
export function isManagedFile(name) {
  return /^article-[a-z0-9-]+\.html$/i.test(name)||/^uploads\/[a-z0-9][a-z0-9_-]*\.(?:jpe?g|png|webp|gif|pdf)$/i.test(name);
}
function validId(value) {
  return typeof value==='string' && /^[a-z0-9][a-z0-9-]*$/i.test(value) && value.length<120;
}
function idFor(title) {
  const slug=text(title).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,52)||'entry';
  return slug+'-'+randomUUID().slice(0,8);
}
export function safeUrl(value) {
  value=text(value,8000).trim();
  if (!value||value.startsWith('/')||/[\\\u0000-\u001f\u007f]/.test(value)) throw new Error('Enter an external URL, email link or site-relative path.');
  const scheme=/^([a-z][a-z0-9+.-]*):/i.exec(value)?.[1]?.toLowerCase();
  if (scheme) {
    if (!['http','https','mailto'].includes(scheme)) throw new Error('That link type is unavailable.');
    const url=new URL(value);
    if (scheme!=='mailto'&&(!/^https?:\/\/[^/]/i.test(value)||!url.hostname||url.username||url.password)) throw new Error('Enter a valid website address.');
    return value;
  }
  const path=decodeURIComponent(value.split(/[?#]/,1)[0]);
  if (path && !validName(path)) throw new Error('Enter a valid page or file path.');
  return value;
}
function email(value) {
  const result=text(value,254).trim();
  if (!/^[^@\s?,#]+@[^@\s?,#]+\.[^@\s?,#]+$/.test(result)) throw new Error('Enter a valid email address.');
  return result;
}
function unpackEmail(value) {
  const [address,...query]=value.slice(7).split('?');
  return {address:decodeURIComponent(address),query:new URLSearchParams(query.join('?'))};
}
function emailField(href,field) {
  const {address,query}=unpackEmail(href);
  if (field==='recipient') return address;
  return ([...query].find(([key])=>key.toLowerCase()===field)?.[1]||'').replace(/\r\n?/g,'\n');
}
function editEmail(href,field,value) {
  const {address,query}=unpackEmail(href);
  if(field==='recipient') return withEmail(email(value),query);
  for(const key of [...query.keys()]) if(key.toLowerCase()===field) query.delete(key);
  if(field==='subject'&&/[\r\n]/.test(value)) throw new Error('Keep the subject on one line.');
  if(value) query.append(field,field==='body'?value.replace(/\r\n?|\n/g,'\r\n'):value);
  return withEmail(address,query);
}
function withEmail(address,query) {
  const encoded=[...query].map(([key,value])=>encodeURIComponent(key)+'='+encodeURIComponent(value)).join('&');
  return 'mailto:'+encodeURIComponent(address).replaceAll('%40','@').replaceAll('%2B','+')+(encoded?'?'+encoded:'');
}
function getHtml(files,name) {
  if(own(files,name)) return files[name];
  const path=join(site,name);
  return existsSync(path)?readFileSync(path,'utf8'):null;
}
function page(files,name) {
  const source=getHtml(files,name);
  if(typeof source!=='string') throw new Error('That page is unavailable.');
  return load(source);
}
function save(files,name,$) { files[name]=$.html(); }

export async function applySiteContentUpdates(store) {
  const needsUpdate=state=>(!state.professorProfileUpdated||!state.homepageArticleLinkRestored||!state.blogLabelsUpdated)&&
    (state.revision||state.account||state.seedImported);
  if(!needsUpdate(await store.read())) return;
  await store.transaction(state=>{
    if(!needsUpdate(state)) return;
    const template=page({},'about.html');
    const qualifications=template('#qualifications .chapter-body > ul').toString();
    const recognition=template('#recognition').toString();
    for(const files of [state.live,state.draft]){
      if(!state.professorProfileUpdated&&typeof files['about.html']==='string'){
        const $=page(files,'about.html');
        const body=$('#qualifications .chapter-body').first();
        const list=body.children('dl.timeline, ul.plain-list').first();
        if(list.length) list.replaceWith(qualifications);
        else body.prepend(qualifications);
        $('#recognition').replaceWith(recognition);
        save(files,'about.html',$);
      }
      if(!state.homepageArticleLinkRestored&&typeof files['index.html']==='string'){
        const $=page(files,'index.html');
        const menu=$('header #nav');
        if(menu.length&&!menu.find('a[href="articles.html"]').length){
          const item=$('<a href="articles.html">Blog</a>');
          const teaching=menu.children('a[href="teaching.html"]').first();
          if(teaching.length) teaching.before(item);
          else menu.append(item);
          save(files,'index.html',$);
        }
      }
      if(!state.blogLabelsUpdated) updateBlogLabels(files);
    }
    state.professorProfileUpdated=true;
    state.homepageArticleLinkRestored=true;
    state.blogLabelsUpdated=true;
    state.revision++;
  });
}
function updateBlogLabels(files) {
  for(const [name,source] of Object.entries(files)){
    if(typeof source!=='string'||!(own(pages,name)||name.startsWith('article-')&&name.endsWith('.html'))) continue;
    const $=load(source);
    const before=$.html();
    $('header #nav a[href="articles.html"]').filter((_,a)=>$(a).text().trim()==='Articles').text('Blog');
    if(name==='articles.html'){
      const title=$('title');
      title.text(title.text().replace(/^Articles(?=\s*\||$)/,'Blog'));
      $('#main h1').filter((_,h)=>$(h).text().trim()==='Articles').text('Blog');
      $('meta[name="description"][content^="Short articles on "]').attr('content',(_,value)=>value.replace('Short articles on ','Short posts on '));
      $('.article-grid[aria-label="Articles"]').attr('aria-label','Blog posts');
      $('.article-grid[aria-label="Sample articles"]').attr('aria-label','Sample posts');
      $('.article-preview-note').filter((_,p)=>$(p).text()==='The articles below are samples for the website preview.')
        .text('The posts below are samples for the website preview.');
    } else if(name.startsWith('article-')){
      $('.article-back').filter((_,a)=>$(a).text().trim()==='Back to articles').text('Back to blog');
      $('.article-pager[aria-label="More articles"]').attr('aria-label','More blog posts');
      $('.article-preview-note').filter((_,p)=>$(p).text()==='Sample article for the website preview.')
        .text('Sample post for the website preview.');
    }
    if($.html()!==before) save(files,name,$);
  }
}
function add($,parent,tag,value,attrs={}) {
  const node=$('<'+tag+'>').attr(attrs);
  if(value!==undefined&&value!==null) node.text(value);
  parent.append(node);
  return node;
}
function paragraphs($,parent,body) {
  for(const paragraph of text(body).trim().split(/\n\s*\n/)) if(paragraph.trim()) add($,parent,'p',paragraph.trim());
}
function internalId($,key) {return $('[id]').filter((_, el)=>$(el).attr('id')===key).first();}
function elementValue(el) {return el.text().trim();}
function articleTitles(files) {
  return new Set([...fallbackHtml,...Object.keys(files)].filter(n=>n.startsWith('article-')&&n.endsWith('.html')&&getHtml(files,n)));
}

export function pageFields(files,name) {
  if(!own(pages,name)) throw new Error('Choose a website page.');
  const $=page(files,name);
  const main=$('#main');
  const groups=[];
  const nodes=new Map();
  function group(title,root,anchor=null) {
    if(!root.length) return;
    const fields=[];
    root.find('h1,h2,h3,h4,p,li,dt,dd,figcaption,small,a,img,summary').add(root.filter('p')).each((_,el)=>{
      const node=$(el), tag=el.name;
      if(node.parents('dialog').length || (tag==='li'&&node.attr('data-citation'))) return;
      const label=elementValue(node);
      let specs;
      if(tag==='img') specs=[['Image file','src','image'],['Image description','alt','short']];
      else if(tag==='a') {
        const href=node.attr('href')||'';
        specs=[['Label for '+label,'text','short']];
        if(name==='contact.html'&&anchor==='cv') {
          if(node.attr('download')===undefined) specs.push(['CV PDF','cv','pdf']);
        } else if(href.startsWith('mailto:')) {
          if(href.slice(7)===label) specs=[['Email address for '+label,'mailto-recipient','email']];
          else specs.push(['Recipient email for '+label,'mailto-recipient','email'],['Email subject for '+label,'mailto-subject','short'],['Prefilled message for '+label,'mailto-body','long']);
        } else specs.push(['Destination for '+label,'href',href.includes('.pdf')?'pdf':'url']);
      } else if(node.children().length) {
        if(['h1','h2','p','li','figcaption','summary'].includes(tag)&&el.children[0]?.type==='text'&&el.children[0].data.trim()) specs=[['Text','leading','long']];
        else if(['h1','h2','summary'].includes(tag)) specs=[['Main wording','formatted','long']];
        else return;
      } else {
        const fieldLabel=({p:'Paragraph',li:'List entry',dt:'Label',dd:'Details',small:'Caption'})[tag]||'Heading';
        specs=[[fieldLabel,'text',['p','li','dd'].includes(tag)?'long':'short']];
      }
      const groupId='email-'+nodes.size;
      for(const [fieldLabel,attr,kind] of specs){
        const id='field-'+nodes.size;
        let value;
        if(attr.startsWith('mailto-')) value=emailField(node.attr('href'),attr.slice(7));
        else if(attr==='text') value=node.text();
        else if(attr==='leading') value=el.children[0].data;
        else if(attr==='formatted') value=label;
        else value=node.attr(attr==='cv'?'href':attr)||'';
        const row={id,label:fieldLabel,value,kind};
        if(attr.startsWith('mailto-')&&(node.attr('href').includes('?')||label!==value)){
          row.group=groupId; row.groupLabel='Email options for '+label;
        }
        if(attr==='mailto-body') row.hint='Shown in the visitor’s email draft. You can leave this blank.';
        fields.push(row); nodes.set(id,{node,attr,anchor,tag});
      }
    });
    groups.push({title,anchor,fields});
  }
  if(name==='index.html') {
    group('Introduction',main.find('.intro').first());
    group('Portrait and caption',main.find('figure').first());
  } else group('Page introduction',main.children('.page-head').first());
  main.children('section[id]').each((_,element)=>{
    const node=$(element), key=node.attr('id');
    if(key==='publication-search'||(name==='index.html'&&key==='publications')||(name==='publications.html'&&key==='books')||(name==='articles.html'&&node.hasClass('article-grid'))) return;
    group(node.children('h2').first().text()||node.children('div').children('h2').first().text()||key.replaceAll('-',' '),node,key);
  });
  return {$,nodes,groups};
}

export function updatePage(files,data) {
  const name=data.page;
  const {$,nodes}=pageFields(files,name);
  if(data.action==='fields') {
    for(const [id,raw] of Object.entries(data.values||{})) {
      const target=nodes.get(id);
      if(!target) throw new Error('This section changed. Reopen it and try again.');
      const {node,attr}=target, value=text(raw);
      if(attr==='text'||attr==='formatted') node.text(value);
      else if(attr==='leading') node[0].children[0].data=value;
      else if(attr==='alt') node.attr(attr,value);
      else if(attr==='cv') $('#cv a[href*=".pdf"]').attr('href',safeUrl(value));
      else if(attr.startsWith('mailto-')) {
        const old=emailField(node.attr('href'),'recipient');
        node.attr('href',editEmail(node.attr('href'),attr.slice(7),value));
        if(attr==='mailto-recipient'&&node.text()===old) node.text(value.trim());
      } else node.attr(attr,safeUrl(value));
    }
    if(name==='index.html'&&$('.lead').length) $('meta[name="description"]').attr('content',$('.lead').first().text());
  } else {
    const item=data.item||{};
    if(data.action==='add-section'){
      const section=add($,$('#main'),'section',null,{id:idFor(item.title),class:'chapter'});
      add($,section,'h2',text(item.title));
      paragraphs($,add($,section,'div',null,{class:'chapter-body'}),item.text);
    } else {
      const section=internalId($,data.anchor);
      if(!section.is('main > section')) throw new Error('Choose a page section.');
      if(data.action==='add-entry'){
        const body=section.children('.chapter-body').first();
        const target=body.length?body:section;
        const list=target.find('ul:not(.citations),ol').first();
        if(list.length&&!item.title&&!item.url) add($,list,'li',text(item.text));
        else {
          if(item.title) add($,target,'h3',text(item.title));
          if(item.text) paragraphs($,target,item.text);
          if(item.url) add($,target,'a',text(item.label||'Read more'),{href:safeUrl(item.url),class:'textlink'});
        }
      } else if(data.action==='remove-entry') {
        const selected=nodes.get(item.field);
        if(!selected||selected.anchor!==data.anchor||!['p','li','h3','h4'].includes(selected.tag)) throw new Error('Choose a paragraph, heading or list entry.');
        selected.node.remove();
      } else throw new Error('Choose an edit to save.');
    }
  }
  save(files,name,$);
}

export function articleRecords(files) {
  const $=page(files,'articles.html');
  return $('.article-card').toArray().map(element=>{
    const card=$(element), id=card.attr('id');
    const detail=page(files,'article-'+id+'.html');
    return {id,title:card.children('h2').text(),topic:card.children('.article-topic').first().text(),summary:card.children('.article-excerpt').text(),
      body:detail('.article-copy p').map((_,p)=>detail(p).text()).get().join('\n\n'),sample:Boolean(detail('.article-preview-note').length)};
  });
}
export function updateArticle(files,data) {
  const records=articleRecords(files);
  const key=data.id||idFor(data.title||'Article');
  if(!validId(key)) throw new Error('Article reference is invalid.');
  const index=records.findIndex(item=>item.id===key);
  if(data.delete){
    if(index<0) throw new Error('Choose an article to remove.');
    records.splice(index,1);
    files['article-'+key+'.html']=null;
  } else {
    for(const field of ['title','topic','summary','body']) if(!text(data[field]).trim()) throw new Error('Enter a title, topic, summary and article text.');
    const record={...data,id:key};
    if(index<0) records.unshift(record);
    else records[index]=record;
  }
  const $=page(files,'articles.html');
  const grid=$('.article-grid').empty().attr('aria-label','Blog posts');
  $('#main .article-preview-note').remove();
  for(const item of records) {
    const card=add($,grid,'article',null,{id:item.id,class:'article-card'});
    add($,card,'p',item.topic,{class:'article-topic'});
    add($,card,'h2',item.title);
    add($,card,'p',item.summary,{class:'article-excerpt'});
    if(item.sample) add($,card,'p','Sample',{class:'article-topic'});
    add($,card,'a','Read more',{href:'article-'+item.id+'.html',class:'textlink','aria-label':'Read more about '+item.title});
  }
  save(files,'articles.html',$);
  for(const [i,item] of records.entries()) {
    const detail=page(files,'articles.html');
    detail('title').text(item.title+' | Professor Innocent Chiluwa');
    detail('meta[name="description"]').attr('content',item.summary);
    const main=detail('#main').empty();
    add(detail,main,'a','Back to blog',{href:'articles.html#'+item.id,class:'article-back'});
    const article=add(detail,main,'article',null,{class:'article-reading'});
    const heading=add(detail,article,'div',null,{class:'page-head article-heading'});
    add(detail,heading,'p',item.topic,{class:'article-topic'});
    add(detail,heading,'h1',item.title);
    add(detail,heading,'p',item.summary,{class:'deck'});
    if(item.sample) add(detail,heading,'p','Sample post for the website preview.',{class:'article-preview-note'});
    paragraphs(detail,add(detail,article,'div',null,{class:'article-copy'}),item.body);
    const pager=add(detail,main,'nav',null,{class:'article-pager','aria-label':'More blog posts'});
    for(const [other,label,rel] of [[i-1,'Previous','prev'],[i+1,'Next','next']]){
      const neighbour=records[other];
      if(neighbour) add(detail,pager,'a',label,{href:'article-'+neighbour.id+'.html',rel,'aria-label':label+': '+neighbour.title});
    }
    save(files,'article-'+item.id+'.html',detail);
  }
}

export function bookRecords(files) {
  const $=page(files,'publications.html'), home=page(files,'index.html');
  const featured=new Set(home('dialog a[href^="publications.html#"]').map((_,el)=>home(el).attr('href').split('#')[1]).get());
  return $('article.volume').toArray().map(el=>{
    const card=$(el), id=card.attr('id');
    return {id,title:card.find('div > h3').first().text(),publisher:card.find('div > .publisher').first().text(),
      credit:card.children('div').find('p').eq(0).text(),summary:card.children('div').find('p').eq(1).text(),
      url:card.children('div').find('a').first().attr('href')||'',cover:card.children('button').find('img').attr('src')||'',
      flyer:card.find('dialog img').attr('src')||'',citation:card.attr('data-citation')||'',theme:card.attr('data-theme')||'media-conflict',featured:featured.has(id)};
  });
}
function publisherLink($,parent,data,style) {
  if(data.url) add($,parent,'a','View at '+data.publisher,{href:safeUrl(data.url),target:'_blank',rel:'noopener noreferrer',class:style});
}
export function updateBook(files,data) {
  const $=page(files,'publications.html'), home=page(files,'index.html');
  const key=data.id||idFor(data.title||'Book');
  if(!validId(key)) throw new Error('Book reference is invalid.');
  const old=internalId($,key).filter('article.volume');
  const grid=home('#publications .grid');
  const selector='a[href="publications.html#'+key+'"]';
  const homeDialog=home('dialog').has(selector);
  const oldTile=grid.find('button').filter((_,el)=>home(el).attr('data-open')===homeDialog.attr('id')).parent();
  homeDialog.remove();
  if(data.delete) {
    if(!old.length) throw new Error('Choose a book to remove.');
    old.remove(); oldTile.remove();
  } else {
    if(!text(data.title).trim()||!text(data.publisher).trim()) throw new Error('Enter the title and publisher.');
    for(const attr of ['url','cover','flyer']) if(data[attr]) safeUrl(data[attr]);
    const cover=data.cover||data.flyer, flyer=data.flyer||cover;
    if(data.featured&&!flyer) throw new Error('Upload a cover or flyer before featuring this book.');
    const card=add($,$('.volumes').first(),'article',null,{id:key,class:cover?'volume':'volume cms-book-no-cover',
      'data-citation':text(data.citation||data.title+'. '+data.publisher+'.'),'data-theme':own(themes,data.theme)?data.theme:'media-conflict'});
    if(old.length){old.before(card);old.remove();}
    const modal='flyer-'+key;
    if(cover) add($,add($,card,'button',null,{type:'button',class:'cover-preview','data-open':modal,'aria-label':'Open flyer for '+data.title}),'img',null,{src:cover,alt:'',loading:'lazy'});
    const details=add($,card,'div');
    add($,details,'span',data.publisher,{class:'publisher'});
    add($,details,'h3',data.title);
    add($,details,'p',text(data.credit||''));
    add($,details,'p',text(data.summary||''));
    const actions=add($,details,'div',null,{class:'actions'});
    publisherLink($,actions,data,'textlink');
    add($,actions,'button','Copy citation',{type:'button',class:'copy-citation'});
    if(flyer) {
      const dialog=add($,card,'dialog',null,{id:modal,class:'flyer-viewer','aria-label':data.title});
      const head=add($,dialog,'div',null,{class:'viewer-header'});
      add($,head,'h2',data.title);
      add($,add($,head,'form',null,{method:'dialog'}),'button','Close ×',{class:'close'});
      add($,dialog,'img',null,{src:flyer,alt:'Publication flyer for '+data.title});
    }
    if(data.featured) {
      const modalId='featured-'+key;
      const tile=add(home,grid,'article');
      if(oldTile.length) oldTile.before(tile);
      const button=add(home,tile,'button',null,{type:'button',class:'book','data-open':modalId});
      add(home,add(home,button,'span',null,{class:'cover'}),'img',null,{src:flyer,alt:'',loading:'lazy'});
      add(home,button,'span',data.publisher,{class:'publisher'});
      add(home,button,'span',data.title,{class:'book-title'});
      const dialog=add(home,home('body'),'dialog',null,{id:modalId,'aria-label':data.title});
      const panel=add(home,dialog,'div',null,{class:'panel'});
      add(home,add(home,panel,'form',null,{method:'dialog'}),'button','Close ×',{class:'close'});
      add(home,panel,'h2',data.title);
      add(home,panel,'p',data.credit||'');
      add(home,panel,'img',null,{src:flyer,alt:'Publication flyer for '+data.title,class:'flyer'});
      publisherLink(home,panel,data,'pill');
      add(home,panel,'a','Book details',{href:'publications.html#'+key,class:'textlink'});
    }
    oldTile.remove();
  }
  save(files,'publications.html',$);
  save(files,'index.html',home);
}

export function paperRecords(files) {
  const $=page(files,'publications.html');
  return $('li[data-citation]').toArray().map(element=>{
    const row=$(element);
    return {id:row.attr('id'),citation:row.attr('data-citation'),section:row.closest('section').attr('id'),theme:row.attr('data-theme')||'media-conflict',url:row.children('a').first().attr('href')||''};
  });
}
export function updatePaper(files,data) {
  const $=page(files,'publications.html');
  const key=data.id||idFor('Publication');
  if(!validId(key)) throw new Error('Publication reference is invalid.');
  const previous=internalId($,key).filter('li[data-citation]');
  if(data.delete) {
    if(!previous.length) throw new Error('Choose a publication to remove.');
    previous.remove();
  } else {
    if(!text(data.citation).trim()) throw new Error('Enter the publication citation.');
    const section=data.section||'conflict-resistance';
    if(!knownSections.includes(section)) throw new Error('Choose a catalogue section.');
    const list=internalId($,section).find('ul.citations').first();
    if(!list.length) throw new Error('Choose a catalogue section.');
    const row=add($,list,'li',data.citation+' ',{id:key,'data-citation':data.citation,'data-theme':own(themes,data.theme)?data.theme:'media-conflict'});
    if(data.url){
      add($,row,'a','Read publication',{href:safeUrl(data.url),target:'_blank',rel:'noopener noreferrer'});
      row.append(' ');
    }
    add($,row,'button','Copy citation',{type:'button',class:'copy-citation'});
    if(previous.length){
      if(previous.parent().is(list)) previous.before(row);
      previous.remove();
    }
  }
  save(files,'publications.html',$);
}

export function siteLinks(files) {
  const $=page(files,'index.html'), contact=page(files,'contact.html');
  const emails=contact('#enquiries a[href^="mailto:"]').map((_,el)=>emailField(contact(el).attr('href'),'recipient')).get();
  const result={identity:{name:$('header a.name').text(),tagline:$('footer .foot p').first().text(),primary:emails[0]||'',secondary:emails[1]||''}};
  for(const [kind,selector] of [['menu','header #nav a'],['profiles','footer nav a']]){
    result[kind]=$(selector).toArray().map(el=>{
      const a=$(el), mark=a.children('span').text();
      const visible=a.text().trim();
      return {label:a.attr('aria-label')?.split(' (opens')[0]||(mark&&visible.startsWith(mark+' ')?visible.slice(mark.length+1):visible),href:a.attr('href'),mark};
    });
  }
  return result;
}
export function updateLinks(files,data) {
  const existing=siteLinks(files).identity;
  const identity=data.identity;
  if(!text(identity.name,120).trim()) throw new Error('Enter the website name.');
  const primary=email(identity.primary), secondary=identity.secondary?email(identity.secondary):'';
  const replacements=new Map([[existing.primary,primary],[existing.secondary,secondary]].filter(([before])=>before));
  const names=[...Object.keys(pages),...articleTitles(files)];
  for(const name of names) {
    const $=page(files,name);
    $('header a.name, footer .name').text(identity.name);
    $('footer .foot p').first().text(text(identity.tagline,250));
    $('a[href^="mailto:"]').each((_,el)=>{
      const a=$(el), href=a.attr('href'), old=emailField(href,'recipient');
      if(!replacements.has(old)) return;
      const value=replacements.get(old);
      if(!value){a.remove();return;}
      a.attr('href',editEmail(href,'recipient',value));
      if(a.text()===old) a.text(value);
    });
    if(name==='contact.html'&&secondary&&!existing.secondary) add($,$('#enquiries'),'a',secondary,{href:'mailto:'+secondary,class:'pill'});
    for(const [kind,selector] of [['menu','header #nav'],['profiles','footer nav']]){
      const list=data[kind];
      if(!Array.isArray(list)||list.length>30) throw new Error('Use up to 30 links in each menu.');
      const nav=$(selector).first().empty();
      for(const row of list) {
        const label=text(row.label,150).trim(), href=safeUrl(row.href);
        if(!label) throw new Error('Give every link a label.');
        const a=add($,nav,'a',null,{href});
        if(href===name||(href==='articles.html'&&name.startsWith('article-'))) a.attr('aria-current','page');
        if(/^https?:/i.test(href)) a.attr({target:'_blank',rel:'noopener noreferrer'});
        if(row.mark) {
          add($,a,'span',text(row.mark,12),{class:'profile-mark','aria-hidden':'true'});
          a.append({type:'text',data:' '+label});
        } else a.text(label);
      }
    }
    save(files,name,$);
  }
}

export function checkLinks(files) {
  const names=[...new Set([...fallbackHtml,...Object.keys(files).filter(n=>n.endsWith('.html'))])].filter(n=>typeof getHtml(files,n)==='string');
  const docs=new Map(names.map(name=>[name,page(files,name)]));
  const anchors=new Map(names.map(name=>[name,new Set(docs.get(name)('[id]').map((_,el)=>el.attribs.id).get())]));
  for(const [name,$] of docs){
    $('[href],[src]').each((_,node)=>{
      const value=$(node).attr('href')??$(node).attr('src');
      if(!value||/^[a-z][a-z0-9+.-]*:|^\/\//i.test(value)) return;
      const [raw,hash='']=value.split('#',2);
      const target=decodeURIComponent(raw.split('?',1)[0])||name;
      if(!validName(target)||!(own(files,target)?files[target]!==null:existsSync(join(site,target)))||
          (hash&&docs.has(target)&&!anchors.get(target).has(decodeURIComponent(hash)))) throw new Error('Check the link '+value+' on '+name+' before publishing.');
    });
  }
}
export function decodeUpload(data) {
  const extension=extname(text(data.name,240)).toLowerCase();
  const encoded=text(data.content,4*Math.ceil(10*1024*1024/3));
  if(!encoded||encoded.length%4!==0||!/^[a-z0-9+/]+={0,2}$/i.test(encoded)) throw new Error('Choose a valid file to upload.');
  const raw=Buffer.from(encoded,'base64');
  if(!validMedia(extension,raw)) throw new Error('Choose a valid JPG, PNG, WebP, GIF or PDF up to 10 MB.');
  return {raw,path:'uploads/'+idFor(data.name.slice(0,-extension.length))+extension};
}
export function validMedia(extension,raw) {
  const checks={'.png':raw.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),
    '.jpg':raw.subarray(0,3).equals(Buffer.from([255,216,255])),'.gif':/^GIF8[79]a/.test(raw.subarray(0,6).toString()),
    '.webp':raw.subarray(0,4).toString()==='RIFF'&&raw.subarray(8,12).toString()==='WEBP',
    '.pdf':raw.subarray(0,5).toString()==='%PDF-'};
  return own(checks,extension==='.jpeg'?'.jpg':extension)&&checks[extension==='.jpeg'?'.jpg':extension]&&raw.length<=10*1024*1024;
}
