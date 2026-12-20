// Only entered by the opt-in Mac review launcher. Drive the actual inspector.
export async function reviewGranny(browser,api){
  const root=await browser.reviewOriginal('3ac08232-7964-43d7-9498-b4c85c04853b');
  const get=s=>root.querySelector(s);
  const button=name=>!root.hasAttribute('aria-busy')&&Array.from(root.querySelectorAll('button')).find(b=>b.textContent===name&&!b.disabled);
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function until(test,label){
    const limit=Date.now()+180000;
    while(root.hasAttribute('open')&&Date.now()<limit){
      const result=test();
      if(result)return result;
      await pause(120);
    }
    throw Error('Review stopped at '+label+' · '+get('.lom-status').textContent);
  }
  async function mark(label){
    await pause(650);
    const png=label==='render'?await fetch(get('.kaiso-main img').src).then(r=>r.blob()):undefined;
    await api('granny-review/'+label,png);
    await pause(3500);
  }
  function change(field,value){
    field.value=value;
    field.dispatchEvent(new Event('input',{bubbles:true}));
  }
  const scrub='[aria-label="Storyboard time"]',source='textarea[aria-label="Kaiso source"]';
  const seek=async()=>change(await until(()=>get(scrub),'stage'),4.5);
  await seek();
  const code=get(source);
  await mark('before');
  get('[data-inspect="turn"]').click();
  const scale=get('[data-binding="turn"] [aria-label$=" scale"]');
  if(!scale||Number(scale.value)!==4)throw Error('Unexpected Granny head link.');
  scale.focus();change(scale,-9);
  await until(()=>!code.readOnly&&/let turn = .*scale: -9\b/.test(code.value),'Kaiso update');
  code.focus();
  const start=code.value.indexOf('let turn');
  code.setSelectionRange(start,code.value.indexOf('\n',start));
  await mark('edit');
  button('Preview node changes').click();
  const apply=await until(()=>button('Apply evaluated revision'),'evaluation');
  apply.scrollIntoView({block:'nearest'});
  await pause(2000);apply.click();
  await until(()=>!code.isConnected&&get(source)&&/let turn = .*scale: -9\b/.test(get(source).value),'saved source');
  await seek();
  (await until(()=>button('Render current frame'),'render control')).click();
  await until(()=>get('.kaiso-main img')?.naturalWidth===1920,'1080p frame');
  await mark('render');
}
