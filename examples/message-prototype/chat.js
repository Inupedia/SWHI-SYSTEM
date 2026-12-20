/* global document, DOMParser, clearTimeout, setTimeout, matchMedia, getSelection, innerHeight, innerWidth, window */
'use strict'

const ICON = JSON.parse(document.getElementById('icons').textContent)
const PLAN = 'art/plan.svg'
const PORTRAIT = {"lin": "art/lin.svg", "zhou": "art/zhou.svg", "chen": "art/chen.svg", "me": "art/me.svg", "he": "art/he.svg"}

// 消息、会话与渲染
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)]
const app=$('#app'),chat=$('#chat'),ed=$('#editor'),thread=$('#thread'),pop=$('#pop'),panel=$('#panel'),view=$('#lightbox')
function h(tag,cls,...parts){const node=document.createElement(tag);if(cls)node.className=cls
 node.append(...parts.filter(p=>p!==null&&p!==undefined&&p!==false));return node}
const div=(c,...x)=>h('div',c,...x),span=(c,...x)=>h('span',c,...x)
const parser=new DOMParser(),cache={}
function icon(n){if(!cache[n])cache[n]=document.importNode(parser.parseFromString(ICON[n],'image/svg+xml').documentElement,true);return cache[n].cloneNode(true)}
function act(a,id,c,...content){const b=h('button',c,...content);b.type='button';b.dataset.action=a;if(id!=null)b.dataset.id=id;return b}
function ib(a,id,ic,label){const b=act(a,id,'icon',icon(ic));b.title=label;b.setAttribute('aria-label',label);return b}
function pic(src,c=''){const img=h('img',c);img.src=src;img.alt='';img.draggable=false;return img}
all('[data-icon]').forEach(x=>{x.append(icon(x.dataset.icon));if(x.ariaLabel)x.title=x.ariaLabel})
const people={zhou:['周远','项目负责人','水工一室'],lin:['林知夏','水工设计师','水工一室'],chen:['陈屿','地质工程师','工程地质室'],he:['何嘉宁','设计校核人','水工二室'],me:['许言','水工设计师','水工一室']}
const plans={v3:{name:'溢洪道总平面布置图.pdf',type:'PDF',desc:'2.4 MB',version:'固定 V3',img:PLAN},note:{name:'设计联络会纪要.docx',desc:'86 KB',type:'DOC',version:'跟随最新',text:['本周先完成溢洪道平面布置校核，再汇总各专业意见。','水工一室核对消力池高程，工程地质室更新基础处理说明。','校核完成后由许言整理出图清单。']},xls:{name:'工程量复核清单.xlsx',desc:'124 KB',type:'XLS',version:'固定 V2',text:['01　溢洪道闸室　　　　水工一室　　 已核对','02　消力池　　　　　　水工一室　　 校核中','03　下游护岸　　　　　水工二室　　 待复核']},nr:{name:'坝址勘测记录.pdf',desc:'只限勘测组',type:'PDF',version:'无预览权限',locked:true}}
const tasks={t1:{title:'溢洪道图纸校核',owner:'zhou',done:false},t2:{title:'汇总会审意见',owner:'me',done:false}}
const Members=Object.keys(people),ref=id=>({id}),m=(who,time,...parts)=>({who,time,parts,files:[],count:0})
let msgSeq=0
const rooms=[
 {id:'qx',name:'青溪水库设计群',project:'青溪水库',users:Members,pin:true,
  log:[m('he','10:15','纵剖面已更新，按上午讨论的尺寸调整了。'),
   {...m('zhou','10:18','溢洪道总图更新到第三版了，大家看一下消力池这段。'),files:['v3']},
   m('me','10:21',ref('lin'),' 麻烦再核一下消力池长度，跟纵剖面一致吗？'),
   {...m('lin','10:26',ref('me'),' 核过了，两张图都是 28.00 m，可以出图了。'),count:2}],
  draft:[ref('zhou'),' 我来更新 ',ref('t1'),'，下午三点前发终版。']},
 {id:'lin',pin:true,log:[m('lin','10:12','纵剖面那张我也核过了。')]},
 {id:'hydro',name:'水工一室',users:Members,unread:3,log:[m('he','10:03','下午两点，三楼会议室。'),m('zhou','10:04','我带上新图。'),m('chen','10:05','收到，我提前十分钟到。')]},
 {id:'zhou',unread:1,log:[m('zhou','09:54','这周的出图计划定了吗？')]},
 {id:'river',name:'南溪河道整治项目',project:'南溪河道整治',users:['chen','zhou','he','me'],mention:true,unread:2,log:[m('chen','09:36','监测报告已经收到。'),m('he','09:42',ref('me'),' 复核清单帮忙看一下。')]},
 {id:'chen',log:[m('chen','昨天','好的，明早给你。')]},
 {id:'work',name:'设计联络组',users:Members,log:[{...m('zhou','昨天','这是昨天的会议纪要。'),files:['note']}]},
 {id:'he',log:[m('he','周四','下周的评审材料发你了。')]},
 {id:'land',name:'西岭灌区项目组',project:'西岭灌区',users:Members,log:[m('zhou','周三','下周一现场踏勘。')]}
]
for(const r of rooms){
 r.name??=people[r.id][0];r.users??=[r.id,'me'];r.draft??=[];r.files=[];r.unread??=0
 for(const msg of r.log)msg.id=String(++msgSeq)
}
const landscapes=[
 ['#99caff','#e5f6fe','#608fc9','#286aaf','#085991','#4baaf3'],
 ['#89d6dc','#f0fbde','#58af9e','#19867a','#196d78','#48bfc4'],
 ['#ffbf96','#fff1d4','#d49a76','#ac7257','#8d5844','#ed9b6f']
].map(c=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="'+c[0]+'"/><stop offset=".78" stop-color="'+c[1]+'"/></linearGradient></defs><rect width="80" height="80" fill="url(#a)"/><circle cx="54" cy="21" r="9" fill="#fff9e4"/><path d="M-1 46L18 25L27 33L40 23L66 41L81 19V80H-1" fill="'+c[2]+'"/><path d="M0 45L22 31L41 46L61 32L80 42V80H0" fill="'+c[3]+'"/><path d="M0 54L80 44V80H0" fill="'+c[5]+'"/><path d="M0 35C18 40 22 52 47 55L0 63M80 52L50 61L80 66V80H0V73L62 65L36 61L80 45" fill="'+c[4]+'"/><path d="M30 66L48 65M34 61L44 59M42 51L56 50M19 57L33 56M44 72L65 70" stroke="white" opacity=".7" stroke-width="1.7" stroke-linecap="round"/></svg>'))
function avatar(id,size=38){const a=span('avatar');a.style.setProperty('--size',size+'px');a.setAttribute('aria-hidden','true')
 if(PORTRAIT[id])a.append(pic(PORTRAIT[id]));else{a.classList.add('grp')
 const k=['qx','river','land'].indexOf(id)
 if(k>=0)a.append(pic(landscapes[k]))
 else{a.classList.add('symbol');a.style.setProperty('--s1',id==='work'?'#9b96ec':'#52bfd3');a.style.setProperty('--s2',id==='work'?'#6656c3':'#1984a2');a.append(icon(id==='work'?'MessagesSquare':'Landmark'))}}
 return a}
let room=rooms[0],tab=0,menu='',pane='',failNext=false,toastTimer,returnTo=null
const byId=id=>rooms.find(r=>r.id===id),findMsg=id=>room.log.find(msg=>msg.id===id)
const label=id=>people[id]?'@'+people[id][0]:tasks[id]?.title||plans[id]?.name||byId(id)?.project||'项目'
const plain=parts=>parts.map(p=>typeof p==='string'?p:label(p.id)).join('')
const summary=msg=>plain(msg.parts)||(msg.files?.length?'[文件] '+plans[msg.files[0]].name:'')
function token(id,edit=false){
 const isPerson=!!people[id],isTask=!!tasks[id]
 const t=span('token'+(id==='me'?' me':isTask?' task':''),isPerson?avatar(id,17):icon(isTask?(tasks[id].done?'CircleCheck':'SquareCheck'):plans[id]?'FileText':'FolderKanban'),span('ellipsis',label(id)))
 t.contentEditable='false';t.dataset.ref=id;t.dataset.action='resource';t.dataset.id=id;t.tabIndex=edit?-1:0;t.setAttribute('role','button')
 t.title=isPerson?people[id][1]:isTask?(tasks[id].done?'已完成':'进行中'):label(id)
 return t
}
function partsInto(to,parts,edit=false){to.replaceChildren(...parts.map(p=>typeof p==='string'?document.createTextNode(p):token(p.id,edit)))}
function notice(text){clearTimeout(toastTimer);$('#status').textContent=text;$('#status').classList.add('show');toastTimer=setTimeout(()=>$('#status').classList.remove('show'),2200)}
const docIcon=f=>span('doc'+(f.type==='XLS'?' sheet':f.type==='DOC'?' note':''),f.type)
const fileInfo=f=>span('fileInfo',h('strong','',f.name),h('small','',f.desc+'  ·  '+f.version))
function fileCard(id){const f=plans[id],b=act('preview',id,'file',f.img&&pic(f.img,'plan'),span('meta',docIcon(f),fileInfo(f),icon(f.locked?'LockKeyhole':'Expand')))
 b.title='快速预览 '+f.name;return b}
function sidebar(){
 const q=$('#find').value.trim().toLowerCase()
 $('#hot').hidden=!!q;$('[data-action=clear-find]').hidden=!q
 $('#filters').replaceChildren(...['全部','未读','@我','项目'].map((x,i)=>{const b=act('filter',i,i===tab?'active':'',x);b.setAttribute('aria-pressed',i===tab);return b}))
 const visible=rooms.filter(r=>(tab===0||tab===1&&r.unread||tab===2&&r.log.some(x=>x.parts.some(p=>p.id==='me'))||tab===3&&r.project)
  &&[r.name,...r.users.filter(id=>id!=='me').map(id=>people[id][0])].some(s=>s.toLowerCase().includes(q)))
 $('#rooms').replaceChildren(...visible.map(r=>{
  const last=r.log.at(-1),draft=r!==room&&(plain(r.draft).trim()||r.files.length),flag=draft?'[草稿]':r.mention?'[有人@我]':''
  const body=draft?(plain(r.draft)||'[文件]'):last?(last.who==='me'?'我：':r.users.length>2?people[last.who][0]+'：':'')+summary(last):'还没有消息'
  const b=act('room',r.id,'room'+(r===room?' active':''),avatar(r.id,42),span('text',span('line',span('title',r.name),h('time','',last?.time||'')),span('line',span('preview',flag?h('em','',flag):null,body),r.unread?span('badge',String(r.unread)):r.pin?icon('Pin'):null)))
  if(r===room)b.setAttribute('aria-current','true');return b}))
 if(!visible.length)$('#rooms').append(div('empty',q?'没有匹配的会话':'暂无符合条件的会话'))
}
function header(){
 const r=room,group=!people[r.id],title=act(group?'members':'person',r.id,'headname',avatar(r.id,40),span('grow',span('title',span('ellipsis',r.name),icon('ChevronDown')),h('small','ellipsis',group?r.users.length+' 位成员'+(r.project?'  ·  项目群':''):people[r.id][2]+'  ·  '+people[r.id][1])))
 const stack=group?act('members',null,'stack',...r.users.slice(0,3).map(id=>avatar(id,30))):null
 if(stack)stack.ariaLabel='查看群成员'
 const back=ib('sidebar',null,'PanelLeft','会话列表');back.classList.add('smallOnly')
 $('#head').replaceChildren(back,title,span('grow'),stack,group&&span('sep'),ib('history',null,'Search','搜索聊天记录'),ib('historyFiles',null,'FolderOpen','会话文件'),ib('settings',null,'Ellipsis','更多会话操作'))
}
function drawMsg(msg){
 const mine=msg.who==='me',a=act('person',msg.who,'who',avatar(msg.who,36));a.ariaLabel=people[msg.who][0]
 const el=h('article','msg'+(mine?' mine':''),a);el.dataset.msg=msg.id
 const col=div('column',div('by',h('b','',mine?'我':people[msg.who][0]),h('time','',msg.time)))
 if(msg.parts.length||msg.reply){
  const bubble=div('bubble');partsInto(bubble,msg.parts)
  if(msg.reply){const prev=findMsg(msg.reply);if(prev)bubble.prepend(act('goto',prev.id,'quote',people[prev.who][0]+'：'+summary(prev).slice(0,55)))}
  col.append(bubble)}
 for(const id of msg.files)col.append(fileCard(id))
 if(msg.task)col.append(act('task',msg.task,'reaction',icon('SquareCheck'),tasks[msg.task].title))
 if(msg.count||msg.liked){const like=act('like',msg.id,'reaction'+(msg.liked?' active':''),span('','👍'),String(msg.count+Number(!!msg.liked)));like.ariaLabel=msg.liked?'取消点赞':'点赞';col.append(like)}
 if(msg.state){const info=msg.state==='bad'?div('stamp bad',icon('CircleAlert'),'模拟发送失败',act('retry',msg.id,'','重试')):div('stamp',icon(msg.state==='wait'?'Clock':'Check'),'模拟'+(msg.state==='wait'?'发送中':'已发送'));col.append(info)}
 col.append(div('actions',ib('reply',msg.id,'Reply','回复'),ib('like',msg.id,'ThumbsUp',msg.liked?'取消点赞':'点赞'),ib('msgmenu',msg.id,'Ellipsis','更多消息操作')))
 if(matchMedia('(hover:none),(pointer:coarse)').matches)col.querySelector('.by').append(col.querySelector('.actions'))
 el.append(col);return el
}
function timeline(){chat.replaceChildren(div('day','今天'),...room.log.map(drawMsg));if(!room.log.length)chat.append(div('empty','和'+room.name+' 打个招呼吧'))}
function bottom(){thread.scrollTop=thread.scrollHeight;$('#newer').hidden=true}
function switchTo(id){
 hidePop();closePane();app.classList.remove('sideOpen')
 if(room.id!==id){saveDraft();room.y=thread.scrollTop;room.atEnd=nearBottom();room=byId(id);loadDraft();header();timeline()
 if(room.atEnd!==false)bottom();else{thread.scrollTop=room.y;setLatest()}}
 else bottom()
 room.unread=0;room.mention=false;sidebar();if(matchMedia('(hover:hover)').matches)focusEditor()
}
function nearBottom(){return thread.scrollHeight-thread.scrollTop-thread.clientHeight<32}
function setLatest(){$('#newer').hidden=nearBottom();$('#newer').replaceChildren(icon('ArrowDown'),'回到最新')}
function gotoMessage(id){closePane();hidePop();const row=all('.msg').find(x=>x.dataset.msg===id);if(row){row.scrollIntoView({block:'center',behavior:reduce()?'instant':'smooth'});row.classList.remove('flash');void row.offsetWidth;row.classList.add('flash')}}
const reduce=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
thread.addEventListener('scroll',setLatest,{passive:true})


// 输入、提及与发送
let lastRange=null,composing=false,mentionRange=null,pickIndex=0,candidates=[],armed=null
function readSegments(parent=ed){
 const out=[]
 function text(s){if(!s)return;if(typeof out.at(-1)==='string')out[out.length-1]+=s;else out.push(s)}
 function walk(node){
  if(node.nodeType===3){text(node.data.replaceAll('\u200b',''));return}
  if(node.dataset?.ref){out.push(ref(node.dataset.ref));return}
  if(node.nodeName==='BR'){text('\n');return}
  if(node!==parent&&['DIV','P'].includes(node.nodeName)&&node.previousSibling)text('\n')
  for(const ch of node.childNodes)walk(ch)
 }
 walk(parent);return out
}
function saveDraft(){room.draft=readSegments();$('#send').disabled=!plain(room.draft).trim()&&!room.files.length}
function loadDraft(){lastRange=null;armed=null;mentionRange=null;partsInto(ed,room.draft,true);extras();saveDraft()}
function extras(){
 $('#tray').replaceChildren(...room.files.map(id=>{const f=plans[id];return div('picked',act('preview',id,'plain',docIcon(f),fileInfo(f)),ib('remove',id,'X','移除 '+f.name))}))
 const q=findMsg(room.reply);$('#reply').replaceChildren()
 if(q)$('#reply').append(icon('Reply'),span('ellipsis',people[q.who][0]+'：'+summary(q)),ib('cancelReply',null,'X','取消回复'))
 saveDraft()
}
function currentRange(){
 const s=getSelection();if(!s.rangeCount)return null
 const r=s.getRangeAt(0);return ed.contains(r.commonAncestorContainer)?r:null
}
function endRange(){const r=document.createRange();r.selectNodeContents(ed);r.collapse(false);return r}
function selectRange(r){ed.focus({preventScroll:true});getSelection().removeAllRanges();getSelection().addRange(r);lastRange=r.cloneRange()}
function focusEditor(){const r=lastRange&&ed.contains(lastRange.commonAncestorContainer)?lastRange:endRange();selectRange(r)}
function disarm(){armed?.classList.remove('selected');armed=null}
document.addEventListener('selectionchange',()=>{
 const r=currentRange();if(!r)return;lastRange=r.cloneRange()
 if(r.collapsed)disarm()
 if(menu==='mention'&&r.collapsed&&!composing&&document.activeElement===ed){const mark=matchAt();if(!mark||mark.query!==mentionRange?.query||mark.range.startContainer!==mentionRange.range.startContainer)hidePop()}
})
function replaceSelection(val,range=null){
 disarm();const r=range||currentRange()||lastRange||endRange();r.deleteContents()
 const inserted=typeof val==='string'?document.createTextNode(val):token(val.id,true)
 r.insertNode(inserted);r.setStartAfter(inserted)
 if(typeof val!=='string'){inserted.classList.add('newtoken')
  const trailing=document.createTextNode(' ');inserted.after(trailing);r.setStart(trailing,1)}
 else r.setStart(inserted,inserted.length)
 r.collapse(true);selectRange(r);ed.normalize();lastRange=currentRange()?.cloneRange();saveDraft()
}
function matchAt(){
 const r=currentRange();if(!r||!r.collapsed)return
 let node=r.startContainer,pos=r.startOffset
 if(node===ed&&pos){node=ed.childNodes[pos-1];pos=node.length}
 if(node?.nodeType!==3||!pos)return
 const before=node.data.slice(0,pos)
 const found=/(?:^|[^A-Za-z0-9._%+@-])@([^\s@，。！？、：；]{0,20})$/u.exec(before);if(!found)return
 if(before.endsWith('@@'))return
 const matched=r.cloneRange();matched.setStart(node,pos-found[1].length-1)
 return {range:matched,query:found[1]}
}
function refreshMentions(){
 if(composing)return
 const found=matchAt()
 if(!found){if(menu==='mention')hidePop();return}
 mentionRange=found;pickIndex=0
 const ids=room.users.filter(id=>id!=='me')
 const pinyin={lin:'linzhixia lzx',zhou:'zhouyuan zy',chen:'chenyu cy',he:'hejianing hjn'}
 candidates=ids.filter(id=>(people[id].join(' ')+pinyin[id]).toLowerCase().includes(found.query.toLowerCase()))
 const list=div('picklist');list.setAttribute('role','listbox');list.id='choices';list.ariaLabel='选择会话成员'
 candidates.forEach(id=>{const opt=act('choose',id,'row',avatar(id,30),span('name',people[id][0]),span('muted',people[id][1]),icon('CornerDownLeft'));opt.role='option';opt.id='pick-'+id;opt.tabIndex=-1;list.append(opt)})
 if(!candidates.length)list.append(div('empty','没有匹配的会话成员'))
 const title=div('line popTitle',h('b','',people[room.id]?'会话成员':'群成员'),h('kbd','','↑ ↓ 选择　↵ 确认'))
 const box=found.range.getBoundingClientRect(),rect=ed.getBoundingClientRect()
 showPop('mention',null,308,[title,list],{left:Math.max(rect.left,box.left-8),top:box.top||rect.top,bottom:box.bottom||rect.bottom})
 ed.setAttribute('aria-controls','choices');markActive()
}
function markActive(){
 all('#choices .row').forEach((el,i)=>{el.classList.toggle('active',i===pickIndex);el.ariaSelected=String(i===pickIndex)
 if(i===pickIndex){ed.setAttribute('aria-activedescendant',el.id);el.scrollIntoView({block:'nearest'})}})
}
function choose(id){if(!mentionRange||!id)return;const range=mentionRange.range;hidePop();replaceSelection(ref(id),range)}
function insertRef(id){hidePop();focusEditor();replaceSelection(ref(id))}
function removeToken(t){
 const before=document.createRange();before.setStartBefore(t);before.collapse(true)
 const after=t.nextSibling;if(after?.nodeType===3&&after.data.startsWith(' '))after.deleteData(0,1)
 t.remove();disarm();ed.normalize();selectRange(before);saveDraft()
}
function deleteAt(e,back){
 const r=currentRange();if(!r)return
 if(armed&&ed.contains(armed)){e.preventDefault();removeToken(armed);return}
 if(!r.collapsed)return
 let node=r.startContainer,k=r.startOffset
 if(node===ed)node=ed.childNodes[k-(back?1:0)]
 else if(node.nodeType===3){
  if(back&&k!==0&&!(k===1&&node.data[0]===' ')||!back&&k!==node.length)return
  node=back?node.previousSibling:node.nextSibling}
 while(node?.nodeType===3&&!node.length)node=back?node.previousSibling:node.nextSibling
 if(!node?.dataset?.ref)return
 e.preventDefault();hidePop();armed=node;node.classList.add('selected')
 const s=document.createRange();s.selectNode(node);selectRange(s)
}
ed.addEventListener('keydown',e=>{
 if(e.isComposing||composing||e.keyCode===229)return
 if(menu==='mention'){
  if(['ArrowUp','ArrowDown'].includes(e.key)&&candidates.length){e.preventDefault();pickIndex=(pickIndex+(e.key==='ArrowDown'?1:-1)+candidates.length)%candidates.length;markActive();return}
  if(e.key==='Enter'&&!e.shiftKey||e.key==='Tab'&&candidates.length){e.preventDefault();if(candidates.length)choose(candidates[pickIndex]);else hidePop();return}
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();hidePop();return}
 }
 if(e.key==='Backspace'||e.key==='Delete'){deleteAt(e,e.key==='Backspace');return}
 if(e.key==='Enter'){e.preventDefault();if(e.shiftKey){hidePop();replaceSelection('\n');ed.scrollTop=ed.scrollHeight}else send();return}
 if(e.key==='Escape'&&armed){e.stopPropagation();disarm();getSelection().collapseToEnd()}
})
ed.addEventListener('beforeinput',e=>{if(e.inputType==='insertParagraph'||e.inputType==='insertLineBreak'){e.preventDefault();replaceSelection('\n')}
 if(['deleteContentBackward','deleteContentForward'].includes(e.inputType))deleteAt(e,e.inputType==='deleteContentBackward')})
ed.addEventListener('input',()=>{if(!composing){disarm();if(!ed.textContent&&ed.children.length===1&&ed.firstChild?.tagName==='BR')ed.replaceChildren();saveDraft();refreshMentions()}})
ed.addEventListener('compositionstart',()=>{composing=true})
ed.addEventListener('compositionend',()=>{composing=false;saveDraft();refreshMentions()})
ed.addEventListener('paste',e=>{e.preventDefault();const s=e.clipboardData.getData('text/plain');if(s)replaceSelection(s);refreshMentions()})
ed.addEventListener('drop',e=>{e.preventDefault();notice('使用回形针选择演示文件')})
ed.addEventListener('pointerdown',()=>disarm())
ed.addEventListener('copy',e=>{const r=currentRange();if(!r||r.collapsed)return;e.preventDefault();e.clipboardData.setData('text/plain',plain(readSegments(r.cloneContents())))})
function send(){
 if(composing)return;saveDraft()
 if($('#send').disabled)return
 if(plain(room.draft).length>8000){notice('消息超过 8000 字，请分段发送');return}
 const now=new Date(),msg={...m('me',now.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}),...room.draft),id:String(++msgSeq),files:room.files,reply:room.reply,state:'wait'}
 room.log.push(msg);room.files=[];room.draft=[];room.reply=null;hidePop();loadDraft();focusEditor();sidebar()
 const row=drawMsg(msg);row.classList.add('enter');chat.append(row);bottom();ack(room,msg)
}
function ack(r,msg){const failed=failNext;failNext=false
 setTimeout(()=>{msg.state=failed?'bad':'ok';if(room===r){const atEnd=nearBottom();refreshMsg(msg);if(atEnd)bottom()}},520)}
function refreshMsg(msg){const node=all('.msg').find(x=>x.dataset.msg===msg.id);if(node)node.replaceWith(drawMsg(msg))}


// 附件、预览和详情面板
let anchor=null,pickerIds=[],scope=0,zoom=100,previewFrom=null,restoreEditor=false
function hidePop(focus=false){
 if(!menu)return;const was=anchor,m=menu;anchor=null;menu='';pop.inert=true;pop.classList.remove('show');pop.classList.add('exit')
 ed.removeAttribute('aria-activedescendant');ed.removeAttribute('aria-controls');mentionRange=null;was?.classList.remove('on')
 if(focus){if(['files','emoji','more','mention','resource-edit'].includes(m))focusEditor();else if(was?.isConnected)was.focus({preventScroll:true})}
}
pop.addEventListener('animationend',event=>{if(!menu&&event.target===pop&&pop.classList.contains('exit')){pop.hidden=true;pop.classList.remove('exit');pop.replaceChildren()}})
function showPop(name,trigger,w,content,position=null){
 const repeat=menu===name;const mark=mentionRange
 if(menu&&!repeat)hidePop()
 if(name==='mention')mentionRange=mark
 pop.inert=false;pop.classList.remove('exit');menu=name;anchor=trigger;trigger?.classList.add('on');pop.hidden=false;pop.style.width=w+'px';pop.replaceChildren(...content)
 const rect=position||trigger.getBoundingClientRect()
 if(['files','more','emoji'].includes(name))rect.y=$('#composer').getBoundingClientRect().top
 pop.style.top='0px';pop.style.left='0px'
 const bw=pop.offsetWidth,bh=pop.offsetHeight
 const top=rect.top>bh+16?rect.top-bh-8:rect.bottom+bh+12<=innerHeight?rect.bottom+8:Math.max(10,innerHeight-bh-12)
 pop.style.top=Math.min(innerHeight-bh-10,Math.max(10,top))+'px'
 pop.style.left=Math.max(10,Math.min(innerWidth-bw-10,rect.left))+'px'
 if(!repeat)pop.classList.add('show')
 if(name!=='mention'&&name!=='resource-edit')(pop.querySelector('input')||pop.querySelector('button:not(:disabled)'))?.focus({preventScroll:true})
}
const row=(action,id,ic,txt,side)=>act(action,id,'row',icon(ic),span('grow ellipsis',txt),side&&span('muted',side))
const rule=()=>div('rule')
function searchBox(prompt,fn){const field=h('input');field.placeholder=prompt;field.ariaLabel=prompt;field.oninput=()=>fn(field.value.trim());return h('label','search',icon('Search'),field)}
function profile(id){const [name,job,unit]=people[id];return div('identity',avatar(id,46),div('grow',h('h3','',name),div('muted',unit+' · '+job)))}
function person(id,target){
 const edit=ed.contains(target)
 const contents=[profile(id)]
 if(id!=='me'){contents.push(rule(),row('dm',id,'MessageCircle','发消息'))
 if(room.users.includes(id)&&!edit)contents.push(row('insert',id,'AtSign','在此提及'))}
 if(edit)contents.push(rule(),row('del-ref',id,'X','移除此提及'))
 if(id==='me'&&!edit)contents.push(div('detail','这是你的演示身份。消息仅保留在当前页面。'))
 showPop(edit?'resource-edit':'person',target,244,contents)
}
function resource(id,target){
 if(people[id]){person(id,target);return}
 if(plans[id]){preview(id,target);return}
 if(!ed.contains(target)){if(tasks[id])taskPane(id);else projectPane(id);return}
 showPop('resource-edit',target,245,[div('line popTitle',h('b','ellipsis',label(id))),row(tasks[id]?'task':'project',id,'PanelRight','查看详情'),row('del-ref',null,'X','移除此引用')])
}
function openFiles(target){
 pickerIds=[...room.files];scope=0
 const card=div('picker'),field=searchBox('搜索文件名',filter),tabs=h('nav'),list=div('scroll'),add=act('attach',null,'primary','添加')
 card.append(h('header','',h('h2','','添加附件'),ib('closePop',null,'X','取消选择')),field,tabs,list,h('footer','',h('small','','使用原文件的访问权限'),add))
 function filter(){
  const q=field.querySelector('input').value.trim().toLowerCase()
  tabs.replaceChildren(...['最近使用',room.project?'项目文件':'共享文件'].map((txt,i)=>{const b=h('button',i===scope?'active':'',txt);b.onclick=()=>{scope=i;filter()};return b}))
  const items=(scope?['v3','xls','nr']:['v3','note','xls']).filter(id=>plans[id].name.toLowerCase().includes(q))
  list.replaceChildren(...items.map(id=>{const f=plans[id],selected=pickerIds.includes(id)
   const button=h('button','frow'+(selected?' sel':''),f.img?pic(f.img):docIcon(f),fileInfo(f),icon(f.locked?'LockKeyhole':selected?'CheckCheck':'Square'));button.ariaPressed=String(selected);button.disabled=!!f.locked
   button.onclick=()=>{if(selected)pickerIds=pickerIds.filter(x=>x!==id);else pickerIds.push(id);filter();list.querySelectorAll('button')[items.indexOf(id)]?.focus({preventScroll:true})};return button}))
  if(!items.length)list.append(div('empty','没有匹配的文件'))
  add.textContent=room.files.length?'确认 ('+pickerIds.length+')':'添加'+(pickerIds.length?' ('+pickerIds.length+')':'')
  add.disabled=!pickerIds.length&&!room.files.length
 }
 filter();showPop('files',target,392,[card])
}
function preview(id,target){
 hidePop();zoom=100;const f=plans[id];previewFrom=target;restoreEditor=$('#composer').contains(target)
 const header=h('header','',docIcon(f),fileInfo(f),ib('closeView',null,'X','关闭预览'))
 const viewer=div('viewer');viewer.tabIndex=0;viewer.ariaLabel='预览内容'
 if(f.locked)viewer.append(div('empty','没有查看此文件的权限'))
 else if(f.img)viewer.append(pic(f.img))
 else viewer.append(div('paper',h('h2','',f.name.split('.')[0]),...f.text.map(s=>h('p','',s))))
 const scale=span('','100%');scale.id='scale'
 const footer=h('footer','',ib('zoomOut',null,'ZoomOut','缩小'),scale,ib('zoomIn',null,'ZoomIn','放大'),ib('resetZoom',null,'RotateCcw','还原大小'))
 view.replaceChildren(header,viewer);if(!f.locked)view.append(footer)
 view.showModal();if(!f.locked)updateZoom()
}
function updateZoom(){const target=$('.viewer').firstElementChild;target.style.width=zoom+'%';if(target.classList.contains('paper'))target.style.fontSize=14*zoom/100+'px'
 $('#scale').textContent=zoom+'%';$('[data-action=zoomOut]').disabled=zoom<=50;$('[data-action=zoomIn]').disabled=zoom>=225}
view.addEventListener('close',()=>{if(restoreEditor)focusEditor();else previewFrom?.focus({preventScroll:true});previewFrom=null})
view.addEventListener('click',e=>{if(e.target===view)view.close()})
function openPane(kind,title,...content){
 if(!pane)returnTo=document.activeElement
 const last=nearBottom();hidePop();app.classList.remove('sideOpen')
 pane=kind;panel.inert=false;panel.replaceChildren(h('header','paneHead',h('h2','',title),ib('dismiss',null,'X','关闭面板')),div('paneBody scroll',...content));app.classList.add('paneOpen')
 if(last)bottom()
 panel.querySelector('input')?.focus({preventScroll:true})
}
function closePane(){
 if(!pane)return;const last=nearBottom();pane='';app.classList.remove('paneOpen');panel.inert=true
 if(last)bottom();if(returnTo?.isConnected)returnTo.focus({preventScroll:true});returnTo=null
}
function peoplePane(creating=false){
 const users=creating?Members.filter(x=>x!=='me'):room.users,list=div(''),box=searchBox('搜索姓名或专业',filter)
 function filter(q=''){const ids=users.filter(id=>people[id].join(' ').includes(q))
  list.replaceChildren(...ids.map(id=>act(creating?'dm':'person',id,'row',avatar(id,35),span('grow',h('strong','',people[id][0]+(id==='me'?'（我）':'')),span('muted',people[id][1])),icon(creating?'MessageCircle':'ChevronRight'))))
  if(!ids.length)list.append(div('empty','未找到成员'))}
 filter();openPane(creating?'new':'members',creating?'发起私聊':'群成员 · '+users.length,box,list)
}
function projectPane(id){
 const r=byId(id);openPane('project','项目详情',div('identity',avatar(id,46),h('h3','',r.project)),rule(),div('detail',r.name+' · '+r.users.length+' 位成员'),row('room',id,'MessagesSquare','进入项目群'),id==='qx'?row('preview','v3','FileText','溢洪道总图 · V3'):null)
}
function taskPane(id){
 const t=tasks[id];openPane('task','任务详情',div('line popTitle',h('b','',t.done?'已完成':'进行中'),icon(t.done?'CircleCheck':'Clock')),h('h3','taskText',t.title),rule(),div('detail','负责人'),profile(t.owner),t.origin?row('goto',t.origin,'MessageSquare','回到原消息'):null,
 act('toggleTask',id,'primary',t.done?'重新打开任务':'标记完成'))
}
function historyPane(files=false){
 const list=div(''),search=searchBox(files?'搜索会话文件':'搜索消息或发言人',filter)
 function filter(q=''){
  const lower=q.toLowerCase();list.replaceChildren()
  if(files){
   for(const id of new Set(room.log.flatMap(msg=>msg.files).reverse())){const f=plans[id];if(f.name.toLowerCase().includes(lower))list.append(act('preview',id,'frow',docIcon(f),fileInfo(f),icon('Expand')))}
  }else for(const msg of [...room.log].reverse()){
   const who=people[msg.who][0],txt=summary(msg)
   if((txt+who).toLowerCase().includes(lower))list.append(act('goto',msg.id,'row item',h('small','',who+'　'+msg.time),span('',txt.slice(0,100))))}
  if(!list.children.length)list.append(div('empty',q?'没有搜索结果':files?'本会话还没有文件':'本会话还没有消息'))
 }
 filter();openPane(files?'historyFiles':'history',files?'会话文件':'聊天记录',search,list)
}
function inserts(target){
 const content=[div('line popTitle',h('b','','引用任务')),...Object.entries(tasks).slice(0,5).map(([id,t])=>row('insert',id,t.done?'CircleCheck':'SquareCheck',t.title,t.done?'已完成':'进行中')),rule(),div('line popTitle',h('b','','引用项目'))]
 for(const r of rooms.filter(r=>r.project))content.push(row('insert',r.id,'FolderKanban',r.project))
 showPop('more',target,294,content)
}


// 交互与键盘操作
document.addEventListener('pointerdown',e=>{
 const button=e.target.closest('[data-action]')
 if(button?.dataset.action==='choose'||button?.closest('#composer')&&!e.target.closest('#editor')||button?.closest('#editor'))e.preventDefault()
 if(menu&&!pop.contains(e.target)&&!anchor?.contains(e.target)){hidePop()}
})
pop.addEventListener('pointermove',e=>{const option=e.target.closest('[role=option]');if(option&&menu==='mention'){pickIndex=candidates.indexOf(option.dataset.id);markActive()}})
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-action]');if(!b)return
 const {action:a,id}=b.dataset
 if(menu&&b===anchor&&a!=='resource'){hidePop(true);return}
 if(pop.contains(b)&&!['choose','del-ref','closePop'].includes(a))hidePop()
 if(['members','history','historyFiles'].includes(a)&&a===pane&&$('#head').contains(b)){closePane();return}
 switch(a){
 case 'filter':tab=Number(id);sidebar();break
 case 'clear-find':$('#find').value='';sidebar();$('#find').focus();break
 case 'room':switchTo(id);break
 case 'sidebar':closePane();app.classList.add('sideOpen');break
 case 'theme':{const d=document.documentElement.classList.toggle('dark');b.replaceChildren(icon(d?'Sun':'Moon'));b.ariaLabel=b.title=d?'切换浅色模式':'切换深色模式';break}
 case 'self':person('me',b);break
 case 'new':peoplePane(true);break
 case 'dm':switchTo(id);focusEditor();break
 case 'person':person(id,b);break
 case 'dismiss':app.classList.remove('sideOpen');closePane();hidePop();break
 case 'members':peoplePane();break
 case 'history':case 'historyFiles':historyPane(a==='historyFiles');break
 case 'settings':showPop('settings',b,234,[row('historyFiles',null,'FolderOpen','会话文件'),row('pin',null,room.pin?'PinOff':'Pin',room.pin?'取消置顶':'置顶会话'),row('theme',null,document.documentElement.classList.contains('dark')?'Sun':'Moon','切换明暗模式'),rule(),row('fail',null,'CloudOff',failNext?'取消模拟失败':'模拟下次发送失败')]);break
 case 'pin':room.pin=!room.pin;rooms.sort((x,y)=>Number(!!y.pin)-Number(!!x.pin));sidebar();break
 case 'fail':failNext=!failNext;notice(failNext?'下次模拟发送将失败，可在原消息重试':'已恢复正常模拟');break
 case 'resource':resource(id,b);break
 case 'del-ref':{const t=anchor;hidePop();removeToken(t);break}
 case 'at':{
   hidePop();focusEditor()
   const r=currentRange(),before=r?.startContainer.nodeType===3?r.startContainer.data.slice(0,r.startOffset):''
   if(!matchAt())replaceSelection(/[a-z0-9._%+@-]$/i.test(before)?' @':'@')
   refreshMentions();break}
 case 'choose':choose(id);break
 case 'insert':insertRef(id);break
 case 'more':inserts(b);break
 case 'emoji':showPop('emoji',b,266,[div('facegrid',...['👍','👌','👏','🙌','🤝','🙏','😊','😄','😁','🤔','😅','🥳','💡','📌','✅','💪','☕','🎉'].map(emoji=>act('face',emoji,'',emoji)))]);break
 case 'face':focusEditor();replaceSelection(id);break
 case 'files':openFiles(b);break
 case 'attach':room.files=[...pickerIds];extras();focusEditor();break
 case 'remove':room.files=room.files.filter(x=>x!==id);extras();focusEditor();break
 case 'preview':preview(id,b);break
 case 'closeView':view.close();break
 case 'zoomIn':zoom+=25;updateZoom();break
 case 'zoomOut':zoom-=25;updateZoom();break
 case 'resetZoom':zoom=100;updateZoom();break
 case 'closePop':hidePop(true);break
 case 'send':send();break
 case 'retry':{const msg=findMsg(id);msg.state='wait';refreshMsg(msg);ack(room,msg);break}
 case 'reply':room.reply=id;extras();focusEditor();break
 case 'cancelReply':room.reply=null;extras();focusEditor();break
 case 'like':{const msg=findMsg(id),end=nearBottom();msg.liked=!msg.liked;refreshMsg(msg);if(end)bottom();break}
 case 'msgmenu':{const msg=findMsg(id);showPop('msgmenu',b,186,[row('reply',id,'Reply','回复'),row('like',id,'ThumbsUp',msg.liked?'取消点赞':'点赞'),rule(),msg.task?row('task',msg.task,'SquareCheck','查看任务'):row('convert',id,'SquareCheck','转为任务')]);break}
 case 'convert':{const msg=findMsg(id);const input=h('input');input.value=summary(msg).slice(0,46);input.maxLength=80;input.ariaLabel='任务标题'
  const add=h('button','primary','创建演示任务');input.oninput=()=>{add.disabled=!input.value.trim()};add.onclick=()=>{if(!input.value.trim())return;const k='task'+msg.id;tasks[k]={title:input.value.trim(),owner:'me',origin:msg.id};msg.task=k;refreshMsg(msg);taskPane(k)}
  openPane('convert','转为任务',div('detail','任务标题'),h('label','search',input),div('detail','由你负责，保留原消息链接。'),add);break}
 case 'toggleTask':{tasks[id].done=!tasks[id].done;const pos=thread.scrollTop;timeline();thread.scrollTop=pos;for(const chip of ed.querySelectorAll('[data-ref]'))if(chip.dataset.ref===id)chip.replaceWith(token(id,true));taskPane(id);break}
 case 'task':taskPane(id);break
 case 'project':projectPane(id);break
 case 'goto':gotoMessage(id);break
 case 'latest':bottom();break
 }
})
document.addEventListener('keydown',e=>{
 if(e.isComposing||composing)return
 if(view.open){if((e.key===' '&&e.target.tagName!=='BUTTON')||e.key==='Escape'){e.preventDefault();view.close()}return}
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();hidePop();closePane();if(innerWidth<1024)app.classList.add('sideOpen');$('#find').focus();return}
 if(e.key==='Escape'){
  if(menu)hidePop(true);else if(pane)closePane();else if(app.classList.contains('sideOpen'))app.classList.remove('sideOpen');else if($('#find').value){$('#find').value='';sidebar()}
  else if(room.reply){room.reply=null;extras()}
 }
 if(e.target.matches('.token[tabindex="0"]')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click()}
 if(menu&&menu!=='mention'&&e.key==='Tab'){const nodes=[...pop.querySelectorAll('input,button:not(:disabled)')];if(!nodes.length)return
 if(document.activeElement===nodes.at(-1)&&!e.shiftKey||document.activeElement===nodes[0]&&e.shiftKey){e.preventDefault();nodes[e.shiftKey?nodes.length-1:0].focus()}}
})
$('#find').addEventListener('input',sidebar)
$('#identity').append(avatar('me',32),h('strong','','许言'),span('demo','本地演示'))
$('#identity').title='模拟身份 · 重新加载后重置'
window.addEventListener('resize',()=>{hidePop();if(innerWidth>=1024)app.classList.remove('sideOpen');setLatest()})
sidebar();header();timeline();loadDraft();bottom();window.addEventListener('load',bottom,{once:true})
