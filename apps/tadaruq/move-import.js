/* استقبال بيانات المستخدم من اللينك القديم: مرة واحدة، ومن غير ما نكتب فوق حاجة موجودة. */
(function(){
  'use strict';
  if(location.hash.indexOf('#move=')!==0)return;
  var FLAG='tadaruq-moved-import-v1',payload=location.hash.slice(6),target='';
  window.stop();
  function go(){
    var t=/^(tasbih\.html|#[a-z]{1,20}|)$/.test(target)?target:'';
    if(t==='tasbih.html'){location.replace('./tasbih.html');return}
    history.replaceState(null,'',location.pathname+location.search+t);location.reload();
  }
  async function unpack(p){
    var s=atob(p.slice(2).replace(/-/g,'+').replace(/_/g,'/')),b=new Uint8Array(s.length);
    for(var i=0;i<s.length;i++)b[i]=s.charCodeAt(i);
    if(p.slice(0,2)==='p.')return new TextDecoder().decode(b);
    return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }
  (async function(){
    var j=JSON.parse(await unpack(payload));
    if(typeof j.target==='string')target=j.target;
    if(localStorage.getItem(FLAG))return;
    if(document.referrer.indexOf('https://abdull2.github.io/')!==0&&!confirm('فيه بيانات جاية من لينك تدارك القديم. تحب تنقلها هنا؟'))return;
    var records={},extra={};
    Object.keys(j.records||{}).forEach(function(k){
      var one={};one[k]=j.records[k];
      if(['onboarding-seen-v4','taz-onboarding-seen-v1','taz-focus-v1'].indexOf(k)>=0)extra[k]=j.records[k];
      else if(TadaruqDataSafety.validateRecords(one).ok)records[k]=j.records[k];
    });
    for(var k in extra)if(!(await TadaruqStorage.rawRead(k)).found)await TadaruqStorage.set(k,extra[k]);
    await TadaruqDataSafety.restorePortableBackup({format:'tadaruq-backup',backupVersion:2,dataVersion:TadaruqDataSafety.CURRENT_DATA_VERSION,records:records,rawLocal:j.rawLocal||{}},'merge');
    localStorage.setItem(FLAG,new Date().toISOString());
  })().catch(function(e){console.error('move import failed',e);alert('ماقدرناش ننقل بياناتك من اللينك القديم. بياناتك لسه محفوظة هناك.')}).then(go);
})();
