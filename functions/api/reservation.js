const courses = {seat:'席のみ',3500:'3,500円',5000:'5,000円',7500:'7,500円',consult:'宴会・貸切の相談'};
const receipts = {
  ja:['縁｜予約リクエスト受付','予約リクエストを受け付けました。まだ予約は確定していません。店舗からの確認連絡をお待ちください。'],
  zh:['縁｜已收到预约申请','已收到您的预约申请，预约尚未确认。请等待店方联系确认。'],
  en:['EN | Reservation request received','We received your request. Your reservation is not confirmed yet. Please wait for confirmation from the restaurant.']
};
const emailOK = s => s.length <= 254 && /^[a-z0-9_+%.-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(s) && !s.includes('..');
const reply = (status,code,extra={}) => Response.json({code,...extra},{status,headers:{'Cache-Control':'no-store'}});
async function post(url,data,headers={}) {
  return fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},
    body:JSON.stringify(data),signal:AbortSignal.timeout(9000)});
}
export async function onRequest({request,env}) {
  const {RESEND_API_KEY:key,RESERVATION_FROM_EMAIL:from,RESERVATION_TO_EMAIL:to,
    TURNSTILE_SITE_KEY:site,TURNSTILE_SECRET_KEY:secret}=env;
  if(!key || !site || !secret || !emailOK(from||'') || !emailOK(to||'') ||
    !from.toLowerCase().endsWith('@mail.en-restaurant.com')) return reply(503,'offline');
  if(request.method==='GET') return reply(200,'ready',{site});
  if(request.method!=='POST') return reply(405,'invalid');
  const url=new URL(request.url);
  if(request.headers.get('Origin')!==url.origin ||
    request.headers.get('Content-Type')?.split(';')[0]!=='application/json' ||
    Number(request.headers.get('Content-Length'))>16384) return reply(400,'invalid');
  let data;
  try {
    const raw=await request.text();
    if(raw.length>16384) return reply(413,'invalid');
    data=JSON.parse(raw);
  } catch {return reply(400,'invalid')}
  const fields=['name','tel','email','date','time','guests','course','requests','lang','token','id'];
  if(!fields.every(k=>typeof data?.[k]==='string')) return reply(400,'invalid');
  const {name,tel,email,date,time,guests,course,requests,lang,token,id}=
    Object.fromEntries(fields.map(k=>[k,data[k].trim()]));
  const when=new Date(date+'T'+time+':00+09:00');
  if(!name || name.length>80 || /\p{Cc}/u.test(name) ||
    !/^\+?[0-9 ()-]{7,30}$/.test(tel) || !/^\d{7,15}$/.test(tel.replace(/\D/g,'')) ||
    (email && !emailOK(email)) || !/^\d{4}-\d\d-\d\d$/.test(date) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !(when.getTime()>Date.now()) ||
    new Date(when.getTime()+32400000).toISOString().slice(0,10)!==date ||
    !['1','2','3','4','5','6','7','8','9-15','16-30','31+'].includes(guests) ||
    !Object.hasOwn(courses,course) || !Object.hasOwn(receipts,lang) ||
    requests.length>1000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(requests) ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) return reply(400,'invalid');
  if(!token || token.length>2048) return reply(403,'verify');
  try {
    const check=await post('https://challenges.cloudflare.com/turnstile/v0/siteverify',{secret,response:token});
    const result=await check.json();
    if(!check.ok || result.success!==true || result.hostname!==url.hostname || result.action!=='reservation')
      return reply(403,'verify');
  } catch {return reply(503,'verify')}
  async function send(kind,message) {
    const r=await post('https://api.resend.com/emails',{from,...message},
      {Authorization:'Bearer '+key,'Idempotency-Key':'reservation-'+kind+'-'+id});
    if(!r.ok) return r.status===409 || r.status>=500 ? 'unknown':'failed';
    return (await r.json()).id ? 'ok':'unknown';
  }
  const slot=date+' '+time+' (JST)';
  try {
    const status=await send('owner',{to,subject:'【縁】予約申請（未確定） '+slot,
      ...(email?{reply_to:email}:{}),
      text:['お客様に連絡して予約を確定してください。','希望日時：'+slot,'人数：'+guests,
        'コース：'+courses[course],'氏名：'+name,'電話：'+tel,'メール：'+(email||'なし'),
        '言語：'+lang,'ご要望・アレルギー：\n'+(requests||'なし')].join('\n')});
    if(status!=='ok') return reply(502,status);
  } catch {return reply(502,'unknown')}
  if(email) {
    const [subject,body]=receipts[lang];
    try {
      if(await send('guest',{to:email,subject,text:body+'\n\n'+slot+'\n縁 EN  06-4950-9995'})!=='ok')
        return reply(200,'partial');
    } catch {return reply(200,'partial')}
  }
  return reply(200,'ok');
}

