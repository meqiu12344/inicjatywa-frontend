// Test komponentu bez dostępu do sieci ani żadnej sesji użytkownika.
// Uruchom z katalogu frontendu.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const req=require('node:module').createRequire(require('node:path').resolve('package.json'));
const ts=req('typescript'), React=req('react'), {renderToStaticMarkup}=req('react-dom/server');
const env={NEXT_PUBLIC_APP_ENV:'test',NEXT_PUBLIC_SITE_URL:'https://test.inicjatywakatolicka.pl',
  NEXT_PUBLIC_TICKET_SALES_ENABLED:'true',NEXT_PUBLIC_TICKET_SALES_LIVE_ENABLED:'false',
  NEXT_PUBLIC_API_BASE_URL:'https://api-test.inicjatywakatolicka.pl'};
function load(file,record={}) {
  const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  const exports={};
  vm.runInNewContext(code,{exports,process:{env},URL,require:n=>record[n]??req(n)});
  return exports;
}
const sales=load('src/lib/ticketSales.ts',{'@/lib/env':load('src/lib/env.ts')});
test('potwierdzenie zawiera przyjęty termin, miejsce i opis, a wcześniejsza wersja nadal działa', () => {
  const { PurchaseTerms } = load('src/app/bilety/PurchaseTerms.tsx', {
    '@/app/bilety/TicketDocument': load('src/app/bilety/TicketDocument.tsx'),
    '@/lib/ticketSales': sales, '@/lib/ticketTime': load('src/lib/ticketTime.ts'),
    '@/lib/utils/polish': load('src/lib/utils/polish.ts'),
    './useTicketDeadlines': { useTicketDeadlines() {} },
  });
  const saved = {
    version: 'IK-B1', accepted_at: '2026-01-03T11:00:00+01:00',
    starts_at: '2027-01-11T13:00:00+01:00', title: 'Warsztaty', sections: [],
    seller: { name: 'Organizator', kind: 'private', phone: '123', email: 'test@example.org' },
  };
  const renderTerms = terms => renderToStaticMarkup(React.createElement(PurchaseTerms, {terms}));
  const prior = renderTerms(saved);
  assert.match(prior, /IK-B1/);
  assert.doesNotMatch(prior, /undefined|Invalid Date/);
  const current = renderTerms({
    ...saved, version: 'IK-B2', ends_at: '2027-01-11T17:00:00+01:00',
    location: {city: 'Kraków', address: 'Rynek 2', country: 'PL'}, participation: 'Stacjonarne',
    items: [{id: 5, name: 'Bilet rodzinny', description: 'Z obiadem <dla rodziny>', required_document: 'Karta Dużej Rodziny', quantity: 2, price: '12.30'}],
  });
  assert.ok(current.includes('Karta Dużej Rodziny'));
  for (const fragment of ['Rynek 2', 'Kraków', 'Stacjonarne', '13:00', '17:00', 'Bilet rodzinny', '2 × 12,30', 'Z obiadem &lt;dla rodziny&gt;']) {
    assert.ok(current.includes(fragment), fragment);
  }
});
const nr='TKT-20261221-X1234';
const sample={order_number:nr,event:{title:'Wydarzenie testowe',id:111},status:'paid',tickets:[{status:'valid'}]};
function render(status,{login=true,number=nr,error=false,other=false,refund,tickets=sample.tickets}={}){
  let options;
  const data=status?{...sample,status,tickets,refund_summary:refund}:undefined;
  const {PaymentResult}=load('src/app/bilety/zakup/PaymentResult.tsx',{
    './selection':load('src/app/bilety/zakup/selection.ts',{'@/lib/ticketSales':sales}),
    'next/navigation':{useSearchParams:()=>new URLSearchParams({order_number:number})},
    'next/link':{__esModule:true,default:({prefetch,...props})=>React.createElement('a',props)},
    '@/lib/ticketSales':sales,
    '@/stores/authStore':{useAuthStore:()=>({isAuthenticated:login,user:login?{id:14}:null}),useHydration:()=>true},
    '@tanstack/react-query':{useQueryClient:()=>({}),useQuery:c=>{options=c;return {data,isError:error}}},
    '@/lib/api/client':{apiClient:{get:async url=>{
      assert.equal(url,'/tickets/order/'+number+'/');return {data:{...data,order_number:other?'TKT-INNY':number}};
    }}},
    '../RefundNotice':load('src/app/bilety/RefundNotice.tsx',{'@/lib/ticketSales':sales,'@/lib/utils/polish':load('src/lib/utils/polish.ts')}),
    '../LatePaymentNotice':{},'../PendingOrderActions':{}
  });
  const html=renderToStaticMarkup(React.createElement(PaymentResult));
  return {html,options};
}
test('Potwierdzona płatność testowa, zamówienie i oba odnośniki',async()=>{
  const {html,options}=render('paid');
  assert.equal(options.enabled,true);
  assert.equal((await options.queryFn()).order_number,nr);
  for(const s of ['Zakup udany!','Testowa płatność została potwierdzona','Nie pobraliśmy pieniędzy','Wydarzenie testowe','href="/moje-bilety"','href="/bilety/zamowienie/'+nr+'"'])assert.ok(html.includes(s),s);
});
test('spór o płatność wstrzymuje wejście i blokuje zwrot całego zamówienia',()=>{
  const tickets=[{status:'valid'},{status:'dispute_hold',qr_code:null}];
  const {html}=render('paid',{tickets});
  assert.match(html,/Wejście wstrzymane. Skontaktuj się z obsługą./);
  assert.doesNotMatch(html,/Zakup udany|Płatność została potwierdzona/);
  assert.equal(sales.ticketQrPayload(tickets[1]),null);
  assert.equal(sales.canRefundOrder({status:'paid',can_refund:true,refund_deadline:'2099-01-01T10:00:00+01:00',tickets}),false);
});
test('Powrót po zalogowaniu zachowuje numer',()=>{
  const {html,options}=render(null,{login:false});
  assert.equal(options.enabled,false);
  assert.ok(html.includes('/logowanie?redirect='+encodeURIComponent('/bilety/zakup/sukces?order_number='+nr)));
});
test('Nieprawidłowy numer nie inicjuje odczytu',()=>{
  const {html,options}=render(null,{number:'invalid'});
  assert.equal(options.enabled,false);assert.match(html,/Brakuje poprawnego numeru/);
});
test('Inna odpowiedź nie potwierdza zakupu',async()=>{
  await assert.rejects(render('paid',{other:true}).options.queryFn(),/numer zamówienia/);
});
test('Oczekiwanie na potwierdzenie i odświeżanie',()=>{
  const {html,options}=render('pending');
  assert.match(html,/Czekamy na potwierdzenie/);assert.doesNotMatch(html,/Zakup udany/);
  const poll=i=>options.refetchInterval({state:{data:{status:'pending'},dataUpdateCount:i}});
  assert.equal(poll(1),3000);assert.equal(poll(15),false);
});
for(const [state,title] of [['refunded','Zwrot potwierdzony'],['failed','Płatność odrzucona'],['expired','Zamówienie wygasło'],['cancelled','Zakup anulowany']]){
  test(title,()=>{const {html}=render(state);assert.ok(html.includes(title));assert.doesNotMatch(html,/Zakup udany/);});
}
test('Błąd serwera nigdy nie wyświetla sukcesu',()=>{
  const {html}=render('paid',{error:true});
  assert.match(html,/Nie udało się potwierdzić/);assert.doesNotMatch(html,/Zakup udany/);
});


test('spóźniona odmowa banku nie potwierdza zwrotu ani zakupu', () => {
  const {html} = render('refunded',{refund:{status:'review',amount_cents:0,pending_cents:0}});
  assert.match(html,/Zwrot wymaga wyjaśnienia/);
  assert.doesNotMatch(html,/Zakup udany|Zwrot potwierdzony|Zamówienie zwrócone/);
});
test('zlecenie zwrotu i późniejsza odmowa zmieniają komunikat', () => {
  const {html,options} = render('paid',{refund:{status:'processing',amount_cents:0,pending_cents:20000}});
  assert.match(html,/Zwrot w toku/);
  assert.match(html,/200,00/);
  assert.equal(options.refetchInterval({state:{data:{status:'paid',refund_summary:{status:'processing'}}}}),15000);
  const failed = render('paid',{refund:{status:'failed',amount_cents:0,pending_cents:0}});
  assert.match(failed.html,/Zwrot nie powiódł się/);
  assert.doesNotMatch(failed.html,/Zwrot w toku|Zakup udany/);
});
test('częściowy zwrot potwierdza tylko zwróconą kwotę', () => {
  const {html} = render('paid',{refund:{status:'partial',amount_cents:4105,pending_cents:0}});
  assert.match(html,/Częściowy zwrot/);
  assert.match(html,/41,05/);
  assert.doesNotMatch(html,/Zakup udany|Zwrot potwierdzony/);
});
test('sprzedaż po zwrotach i przegranym sporze pokazuje faktyczne zero', () => {
  const {SettlementPanel} = load('src/app/bilety/organizator/Settlement.tsx', {
    '@/lib/ticketSales':sales, '@/lib/utils/polish':load('src/lib/utils/polish.ts'),
  });
  const html = renderToStaticMarkup(React.createElement(SettlementPanel,{data:{
    orders:1,gross_cents:20000,refunded_cents:5000,lost_dispute_cents:15000,after_refunds_cents:15000,
    after_disputes_cents:0,fee_cents:2000,review:1,disputed:0,
  }}));
  assert.match(html,/Przegrane spory<\/dt><dd[^>]*>150,00/);
  assert.match(html,/Saldo po zwrotach i sporach<\/dt><dd[^>]*>0,00/);
  assert.match(html,/Rozliczenia do sprawdzenia/);
});

test('sukces kieruje do jednego QR albo listy tylko ważnych biletów z tego zakupu', () => {
  const a = { status: 'valid', ticket_code: 'AAA-111', order_number: nr, order_status: 'paid', ticket_type: { name: 'Ulgowy' } };
  const b = { ...a, ticket_code: 'BBB-222', ticket_type: { name: 'Normalny' } };
  const blocked = [
    { ...a, order_number: 'TKT-OTHER', ticket_code: 'OTHER' }, { ...a, status: 'used', ticket_code: 'USED' },
    { ...a, status: 'expired', ticket_code: 'EXPIRED' }, { ...a, ticket_code: '../OTHER' },
    { ...a, order_status: 'pending', ticket_code: 'NOT-PAID' },
  ];
  const one = render('paid', {tickets: [a, ...blocked]}).html;
  assert.match(one, /href="\/bilety\/AAA-111"/);
  assert.match(one, /Pokaż kupione bilety/);
  assert.doesNotMatch(one, /<details|OTHER|USED|EXPIRED|NOT-PAID/);
  const two = render('paid', {tickets: [a, b, ...blocked]}).html;
  assert.match(two, /Pokaż kupione bilety \(2\)/);
  assert.match(two, /Ulgowy/);
  assert.match(two, /Normalny/);
  assert.match(two, /href="\/bilety\/BBB-222"/);
  assert.doesNotMatch(two, /OTHER|USED|EXPIRED|NOT-PAID/);
  for (const patch of [{error:true},{login:false},{refund:{status:'processing'}},{tickets:[{...a,status:'dispute_hold'}, b]}]) {
    assert.doesNotMatch(render('paid',{tickets:[a,b], ...patch}).html, /Pokaż kupione bilety|AAA-111|BBB-222/);
  }
  assert.doesNotMatch(render('pending', {tickets:[a]}).html, /Pokaż kupione bilety|AAA-111/);
});

test('zwrot niedostępny podaje tylko potwierdzony powód i kontakt z numerem zamówienia', () => {
  const { RefundUnavailable } = load('src/app/bilety/RefundNotice.tsx', {
    '@/lib/ticketSales':sales, '@/lib/utils/polish':load('src/lib/utils/polish.ts'),
  });
  const info = patch => renderToStaticMarkup(React.createElement(RefundUnavailable, {order: {
    ...sample, can_refund:false, refund_deadline:'2099-01-03T11:00:00+01:00', ...patch,
  }}));
  assert.match(info({}), /mailto:media@inicjatywakatolicka.pl\?subject=[^"]*TKT-20261221-X1234/);
  assert.doesNotMatch(info({}), /minął|wykorzystany/);
  assert.doesNotMatch(info({ refund_deadline:'niewiadoma' }), /minął|wykorzystany/);
  assert.match(info({ refund_deadline:'2001-01-03T11:00:00+01:00' }), /Termin zwrotu minął/);
  assert.match(info({ tickets:[{status:'used'}] }), /wykorzystany/);
  assert.equal(info({can_refund:true}), '');
  assert.equal(info({refund_summary:{status:'processing'}}), '');
  assert.equal(info({status:'refunded'}), '');
});
