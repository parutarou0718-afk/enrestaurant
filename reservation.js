(() => {
const copy={
 ja:['ご入力情報は予約対応と連絡のために使用します。メール送信にResend、不正送信防止にCloudflare Turnstileを利用します。','電話でご予約ください。','認証を完了してください。','送信中…','入力内容とご来店日時（日本時間）をご確認ください。','送信できませんでした。お電話でお問い合わせください。','送信結果を確認できません。再送せず、お電話でご確認ください。','予約申請を受け付けました。店舗からの確認連絡で予約が確定します。','受付メールを送信できませんでした。再送は不要です。'],
 zh:['填写的信息仅用于处理预约和联系您。邮件通过 Resend 发送，使用 Cloudflare Turnstile 防止恶意提交。','请致电预约。','请完成安全验证。','正在提交…','请检查填写内容和到店时间（日本时间）。','发送失败，请致电咨询。','无法确认发送结果，请勿重复提交，请致电核实。','已收到预约申请，店方联系确认后预约才生效。','受理邮件未能发送，请勿重复提交。'],
 en:['We use your information to handle your request and contact you. Resend sends emails and Cloudflare Turnstile prevents abuse.','Please call to book.','Please complete verification.','Sending…','Check your details and visit time (Japan time).','Sending failed. Please call us.','Delivery is uncertain. Please call to check before submitting again.','Request received. Your booking is only confirmed when the restaurant contacts you.','We could not send your receipt. Please do not resubmit.']
};
const form=document.querySelector('#reserveForm'), button=form.querySelector('button[type=submit]');
const lang=()=>document.documentElement.lang.split('-')[0];
let state=1, token='', widget, busy=false, locked=false, site;
function display(){
 const c=copy[lang()];
 document.querySelector('#privacy').textContent=c[0];
 document.querySelector('#feedback').textContent=state===8?c[7]+' '+c[8]:c[state]||'';
 button.disabled=busy||locked||!token;
}
let apiLoaded=false;
function unavailable(){
 if(busy||locked)return;
 token='';state=1;display();
}
function render(){
 if(!apiLoaded||busy||locked)return;
 try{ mountWidget(); }catch{ unavailable(); }
}
function mountWidget(){
 if(!site||busy||locked)return;
 if(widget!==undefined)turnstile.remove(widget);
 token='';state=2;display();
 widget=turnstile.render('#challenge',{sitekey:site,language:lang()==='zh'?'zh-cn':lang(),action:'reservation',size:'flexible',
 callback:t=>{token=t;if(state===2||state===1)state=-1;display()},
 'expired-callback':()=>{token='';if(!busy&&!locked)state=2;display()},
 'error-callback':()=>{token='';if(!busy&&!locked)state=1;display();return true}});
}
new MutationObserver(()=>{display();render()}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
for(const [k,n] of Object.entries({name:80,tel:30,email:254,requests:1000}))form.elements.namedItem(k).maxLength=n;
form.elements.tel.pattern='[+]?[0-9 \\(\\)\\-]{7,30}';
form.elements.date.min=new Date(Date.now()+32400000).toISOString().slice(0,10);
display();
form.addEventListener('submit',async e=>{
 e.preventDefault();
 if(busy||locked||!token)return;
 const payload={...Object.fromEntries(new FormData(form)),lang:lang(),token,id:crypto.randomUUID()};
 busy=true;state=3;display();
 const fields=form.querySelectorAll('.f-grid input,.f-grid select,.f-grid textarea');
 fields.forEach(el=>el.disabled=true);
 try{
  const r=await fetch(form.action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(35000)});
  const {code}=await r.json();
  state=r.ok&&code==='ok'?7:r.ok&&code==='partial'?8:({invalid:4,verify:2,failed:5,offline:1}[code]||6);
 }catch{state=6}
 locked=state>=6;busy=false;token='';
 if(state>=7)form.reset();
 if(!locked)fields.forEach(el=>el.disabled=false);
 display();
 if(locked)turnstile.remove(widget);else turnstile.reset(widget);
});
fetch('/api/reservation',{cache:'no-store'}).then(r=>r.json()).then(config=>{
 if(!config.site)return;
 site=config.site;
 const script=document.createElement('script');
 const timeout=setTimeout(unavailable,15000);
 window.onReservationTurnstileLoad=()=>{
  clearTimeout(timeout);
  if(apiLoaded)return;
  apiLoaded=true;
  render();
 };
 script.onerror=()=>{clearTimeout(timeout);unavailable()};
 script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onReservationTurnstileLoad';
 document.head.append(script);
}).catch(()=>display());
})();
