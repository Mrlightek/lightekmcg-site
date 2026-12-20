// Completion is local. Never evaluate the editor buffer or send it to a model.
const owns=(o,key)=>Object.prototype.hasOwnProperty.call(o,key);
const names=o=>Object.keys(o);
const word=/[A-Za-z_0-9]*$/;
const mask=s=>s.replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*/g,m=>' '.repeat(m.length));
// Walk the incomplete argument list. Keep the enclosing method through arrays,
// nested dictionaries, comments and strings containing punctuation.
function argumentContext(text,methods){
  const stack=[];
  let current=null;
  const tokens=/"(?:\\.|[^"\\])*"|\/\/[^\n]*|\.\s*(\w+)\s*(\(|\{\s*(\w+)\s+in\b)|\w+|[^\s]/g;
  for(const match of text.matchAll(tokens)){
    const token=match[0];
    if(token.startsWith('//'))continue;
    if(match[1]&&owns(methods,match[1])){
      current={active:match[1],alias:match[3],used:new Set(),field:'',key:'',parent:'',kind:'method'};
      stack.push(current);
      continue;
    }
    if(!current)continue;
    if(token==='{'||token==='['){
      current={...current,parent:current.field,kind:token,key:''};
      stack.push(current);
    }else if(token==='}'||token===']'||token===')'){
      stack.pop();current=stack[stack.length-1];
    }else if(token===','){
      current.field=current.kind==='['?current.parent:'';
      current.key='';
    }else if(token===':'||token==='='){
      current.field=[current.parent,current.key].filter(Boolean).join('.');
      if(current.kind==='method')current.used.add(current.key);
    }else if(token.startsWith('"')){
      try{current.key=JSON.parse(token);}catch{current.key='';}
    }else if(/^\w+$/.test(token)){
      current.key=token;
    }
  }
  return current??{};
}
function binding(text,objects){
  const match=text.match(/((?:[A-Za-z_]\w*\.)+)\w*$/);
  if(!match)return null;
  const path=match[1].slice(0,-1),[root,...parts]=path.split('.');
  if(!owns(objects,root)||new RegExp('\\blet\\s+'+root+'\\s*=').test(text))return null;
  let entry=objects[root];
  for(const key of parts)entry=owns(entry?.members??{},key)?entry.members[key]:null;
  return {path,entry};
}

function memberHint(info){
  if(info.operation)return info.description;
  const limits=info.min!=null?' · '+info.min+' to '+info.max:'';
  const value=owns(info,'value')?' · '+JSON.stringify(info.value):'';
  return (info.type??info.kind)+(info.count!=null?' · '+info.count+' entries':'')+
    value+(info.unit?' '+info.unit:'')+limits+(info.editable?' · editable':'');
}

function childMembers(scope,methods){
  const out=Object.assign(Object.create(null),scope.entry?.members);
  for(const [label,key] of Object.entries(scope.entry?.methods??{})){
    if(!owns(methods,key))continue;
    const method=methods[key];
    const args=['set','link'].includes(label)?names(out).filter(k=>out[k].editable):
      [...method.required,...method.optional].filter(k=>!['bind','id','object'].includes(k));
    out[label]={operation:key,label,description:method.description,args};
  }
  return out;
}

export function suggestions(source,cursor,methods,objects={}){
  const before=source.slice(0,cursor),plain=mask(before);
  const prefix=before.match(word)[0];
  const receiver=plain.match(/(\w+)\.\w*$/);
  const {active,alias,field,used,kind}=argumentContext(before,methods);
  const method=owns(methods,active)?methods[active]:null;
  const start=cursor-prefix.length;
  const items=[];
  const add=(label,insert=label,back=0)=>{
    if(label.toLowerCase().startsWith(prefix.toLowerCase()))items.push({label,insert,back});
  };
  const scope=binding(plain,objects);
  if(scope&&scope.path!==alias){
    const children=childMembers(scope,methods);
    const linking=/\.link\([^()]*?\b(?!scale\b|offset\b)\w+\s*:\s*[\w.]*$/.test(plain);
    for(const [label,info] of Object.entries(children)){
      if(!label.toLowerCase().startsWith(prefix.toLowerCase()))continue;
      if(linking){
        const frames=/\.frames\.link\([^()]*$/.test(plain);
        if(!info.members&&(!info.editable||Boolean(info.frame)!==frames))continue;
      }
      const call=info.operation&&source[cursor]!=='(';
      const expand=info.members&&source[cursor]!=='.';
      items.push({label,info,insert:label+(call?'()':expand?'.':''),back:call?1:0,expand});
    }
    return {items,start,scope,children};
  }
  const edit=plain.match(/((?:\w+\.)+)(set|link)\([^()]*$/);
  const parent=edit&&binding(edit[1],objects);
  if(parent?.entry?.methods?.[edit[2]]&&/[,(]\s*\w*$/.test(plain)){
    if(edit[2]==='link'&&edit[0].includes(':')){
      for(const label of ['scale','offset'])if(!edit[0].includes(label+':'))add(label,label+': ');
      return {items,start,scope:parent,children:{}};
    }
    const fields=parent.entry.members;
    for(const [label,info] of Object.entries(fields)){
      if(info.editable&&info.writable!==false&&!new RegExp('\\b'+label+'\\s*:').test(edit[0]))add(label,label+': ');
    }
    return {items,start,scope:parent,children:fields};
  }
  const valueSlot=/(?:[:=]|\[|,)\s*[".]?\w*$/.test(before);
  if(method&&field&&valueSlot&&owns(method.choices,field)){
    if(owns(method.enums,field)&&before[start-1]!=='"'){
      const wrap=kind!=='['&&method.lists?.includes(field);
      const unlink=plain.match(/((?:\w+\.)+)unlink\([^()]*$/);
      const fields=unlink&&binding(unlink[1],objects)?.entry?.members;
      for(const name of fields&&fields[Object.keys(fields)[0]]?.frame?names(fields):names(method.enums[field])){
        if(fields&&(!fields[name]?.editable||fields[name].writable===false))continue;
        if(!name.toLowerCase().startsWith(prefix.toLowerCase()))continue;
        const dot=before[start-1]==='.';
        items.push({label:name,insert:wrap?'[.'+name+']':(dot?'':'.')+name,
          from:wrap&&dot?start-1:start,back:0});
      }
    }else for(const value of method.choices[field].filter(v=>typeof v==='string')){
      const quote=before[start-1]==='"';
      add(value,(quote?'':'"')+value+(source[cursor]==='"'?'':'"'));
    }
  }else if(receiver&&receiver[1]!==alias){
    for(const name of names(methods)){
      if(methods[name].root===(receiver[1]==='LOM')){
        const open=source[cursor]==='(';
        add(name,name+(open?'':'()'),open?0:1);
      }
    }
    return {items,start,active:prefix};
  }else if(method&&kind==='method'&&(alias?receiver?.[1]===alias:/[,(]\s*\w*$/.test(plain))){
    const call=plain.match(/(\w+)\.(\w+)\s*(?:\(|\{)[^()]*$/);
    const implicit=call&&owns(objects,call[1])&&owns(objects[call[1]].methods,call[2]);
    for(const key of [...method.required,...method.optional]){
      if(implicit&&['bind','id','object'].includes(key))continue;
      if(!used.has(key))add(key,key+(alias?' = ':': '));
    }
  }else if(/(?:=|return)\s*\w*$/.test(plain)){
    for(const match of plain.matchAll(/\blet\s+(\w+)\s*=/g)){
      if(match.index+match[0].length<start&&match[1]!==plain.match(/let\s+(\w+)\s*=\s*\w*$/)?.[1])add(match[1]);
    }
    for(const name of names(objects))add(name,name+'.');
    add('LOM');
  }
  return {items,start,active,field};
}

function node(tag,text){
  const item=document.createElement(tag);
  item.textContent=text;
  return item;
}
function button(label,action){
  const b=node('button',label);
  b.type='button';b.onclick=action;
  return b;
}
function choices(m,key){
  return owns(m.enums,key)?names(m.enums[key]).map(k=>'.'+k):m.choices[key];
}
function signature(name,m){
  return name+'('+[...m.required,...m.optional.map(k=>k+'?')].join(', ')+')';
}

export function mountKaisoHelp(host,code,methods,objects={}){
  const bar=node('div',''),list=node('div',''),hint=node('div',''),docs=node('div','');
  bar.className=list.className='lom-controls';
  list.style.cssText='overflow:auto;max-height:9rem;flex-wrap:wrap';
  hint.setAttribute('aria-live','polite');
  code.spellcheck=false;
  const select=node('select','');
  select.setAttribute('aria-label','Kaiso method documentation');
  for(const name of names(methods).sort())select.add(new Option(name,name));
  function show(name,field,selected){
    const m=methods[name];
    select.value=name;
    docs.replaceChildren(node('strong',signature(name,m)),node('p',m.description));
    if(m.binding==='security'){
      docs.append(node('p',m.ide.documentation_markdown));
      for(const f of m.functions){
        const auth=f.authorization??{};
        docs.append(node('strong',f.name+' · '+(auth.action_class??'descriptor')),
          node('p',f.description),node('small',[f.returns,auth.approval,...(f.required_permissions??[]),...(f.errors??[])].join(' · ')));
      }
      for(const r of m.relations)docs.append(node('p',r.name+' → '+r.target+' · '+r.cardinality+' · '+r.description));
    }
    const keys=names(m.enums);
    if(owns(m.enums,field)){
      const table=m.enums[field];
      docs.append(node('h4',name+' · '+field));
      const example=owns(table,selected)?selected:names(table)[0];
      const parts=field.split('.');
      const arg=parts.shift();
      let value=m.lists.includes(field)?'[.'+example+']':'.'+example;
      for(const k of parts.reverse()){
        if(['channels','surfaces','shapes'].includes(k))value='['+value+']';
        value='{"'+k+'": '+value+'}';
      }
      if(arg==='edits')value='['+value+']';
      docs.append(node('code',arg+': '+value));
      const rows=node('dl','');
      for(const [key,raw] of Object.entries(table)){
        const term=node('dt','.'+key);
        if(selected===key)term.style.fontWeight='bold';
        const description=m.fields[field]?.enumDocs?.[raw];
        rows.append(term,node('dd',(description?description+' · ':'')+'Stored value '+JSON.stringify(raw)));
      }
      docs.append(rows);
    }
    for(const key of keys){
      if(key!==field)docs.append(button(key+' · '+choices(m,key).length+' options',()=>show(name,key)));
    }
    for(const [key,f] of Object.entries(m.fields)){
      const info=[key,f.type,f.unit,f.min!=null?f.min+' to '+f.max:null,
        f.default!=null?'default '+JSON.stringify(f.default):null,f.enum?.join(', '),f.note].filter(Boolean);
      docs.append(node('p',info.join(' · ')));
    }
    docs.append(button('Close documentation',()=>{docs.replaceChildren();code.focus();}));
  }
  select.onchange=()=>show(select.value);
  bar.append(button('Complete · Ctrl Space',()=>{code.focus();refresh(true);}),select,
    button('Documentation',()=>show(select.value)));
  host.append(bar,hint,list,docs);
  function showMember(path,info){
    docs.replaceChildren(node('strong',path),node('p',memberHint(info)));
    if(info.note)docs.append(node('p',info.note));
    if(info.operation){
      docs.append(node('code',path+'('+info.args.join(', ')+')'),
        button('Method reference',()=>show(info.operation)));
    }else{
      if(info.editable&&owns(info,'value'))docs.append(node('code',path.slice(0,path.lastIndexOf('.'))+'.set('+path.split('.').pop()+': '+JSON.stringify(info.value)+')'));
      if(info.frame)docs.append(node('small','Frame channel · '+info.frame.channel+' · '+(info.writable?'source or target':'source only')));
      if(owns(info,'value'))docs.append(node('small','Reads the selected revision. Use link to follow future edits.'));
      if(info.editable)docs.append(button('Live property links',()=>show('link')));
      for(const [label,child] of Object.entries(childMembers({entry:info},methods))){
        docs.append(button(label+' · '+memberHint(child),()=>showMember(path+'.'+label,child)));
      }
    }
    docs.append(button('Close documentation',()=>{docs.replaceChildren();code.focus();}));
  }
  for(const key of names(objects)){
    bar.append(button(key+'.',()=>showMember(key,objects[key])));
  }
  let index=0;
  function refresh(open=false){
    const cursor=code.selectionStart;
    const {items,start,active,field,scope,children}=suggestions(code.value,cursor,methods,objects);
    const token=code.value.slice(start,cursor)+code.value.slice(cursor).match(/^\w*/)[0];
    const name=owns(methods,active)&&field?active:owns(methods,token)?token:active;
    list.replaceChildren();hint.replaceChildren();index=0;
    if(scope?.entry){
      const info=children[token]??scope.entry;
      const path=scope.path+(children[token]?'.'+token:'');
      hint.append(button(path+' · '+memberHint(info),()=>showMember(path,info)));
    }else if(owns(methods,name)){
      select.value=name;
      const m=methods[name];
      hint.append(button(signature(name,m),()=>show(name,field,token)));
      if(owns(m.fields,field)){
        const f=m.fields[field];
        hint.append(node('small',[field,f.type,f.unit,f.min!=null?f.min+' to '+f.max:null,f.note].filter(Boolean).join(' · ')));
      }
      if(owns(m.choices,field)){
        const values=choices(m,field);
        const sample=values.slice(0,5).join(' · ')+(values.length>5?' …':'');
        hint.append(button(field+' · '+sample,()=>show(name,field,token)));
      }
    }
    if(!open||cursor!==code.selectionEnd)return;
    for(const item of items){
      const cases=methods[active]?.enums?.[field];
      const isCase=cases&&owns(cases,item.label);
      const suffix=item.info?' · '+(item.info.operation?'function':item.info.type):'';
      const b=button((isCase?'.':'')+item.label+suffix,()=>{
        code.focus();
        const from=item.from??start;
        const end=isCase?cursor+code.value.slice(cursor).match(/^\w*/)[0].length:cursor;
        code.setRangeText(item.insert,from,end,'end');
        const caret=from+item.insert.length-item.back;
        code.setSelectionRange(caret,caret);
        code.dispatchEvent(new Event('input',{bubbles:true}));
        refresh(!!item.expand);
      });
      if(item.info){
        b.title=memberHint(item.info);
        b.onmouseenter=()=>hint.replaceChildren(button(scope.path+'.'+item.label+' · '+b.title,
          ()=>showMember(scope.path+'.'+item.label,item.info)));
      }
      if(isCase)b.title=active+' · '+field+' → '+JSON.stringify(cases[item.label]);
      list.append(b);
    }
    mark();
  }
  function mark(){
    list.children[index]?.scrollIntoView?.({block:'nearest'});
    list.children[index]?.onmouseenter?.();
    Array.from(list.children).forEach((b,i)=>{b.style.outline=i===index?'2px solid currentColor':'';});
  }
  code.addEventListener('input',e=>refresh(!e.isComposing&&!!e.data&&/[\w.(:,=\["]$/.test(e.data)));
  code.addEventListener('click',e=>{
    refresh(false);
    if(e.metaKey||e.ctrlKey){
      const token=code.value.slice(0,code.selectionStart).match(word)[0]+code.value.slice(code.selectionStart).match(/^\w*/)[0];
      const {active,field}=argumentContext(code.value.slice(0,code.selectionStart),methods);
      if(binding(mask(code.value.slice(0,code.selectionStart)),objects))hint.firstChild?.click();
      else if(owns(methods,active)&&owns(methods[active].enums,field))show(active,field,token);
      else if(owns(methods,token))show(token);
    }
  });
  code.addEventListener('keydown',e=>{
    if(e.isComposing)return;
    if(e.key==='F1'){e.preventDefault();refresh(false);hint.firstChild?.click();return;}
    if(e.ctrlKey&&e.code==='Space'){e.preventDefault();refresh(true);return;}
    const n=list.children.length;
    if(!n)return;
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();list.replaceChildren();}
    else if(['ArrowUp','ArrowDown'].includes(e.key)){
      e.preventDefault();index=(index+(e.key==='ArrowUp'?-1:1)+n)%n;mark();
    }else if(['Tab','Enter'].includes(e.key)&&!e.shiftKey){
      e.preventDefault();list.children[index].click();
    }else if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key))list.replaceChildren();
  });
}
