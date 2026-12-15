const $=id=>document.getElementById(id)
const data=async name=>(await fetch('./data/'+name+'.json',{cache:'no-cache'})).json()
const money=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD'})
const sum=a=>a.reduce((x,y)=>x+y,0)
const change=(v,p)=>p==null?'':(v>p?'+':'')+money(Math.round((v-p)*100)/100)+(p?' ('+((v/p-1)*100).toFixed(1)+'%)':'')
const table=(head,rows)=>'<table><thead><tr>'+head.map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const names={21720:'Fairfield City Schools',30060:'Butler County vocational schools',10090:'Butler County',52620:'Fairfield City',41730:'Fairfield Township',61238:'Lane Public Library',61267:'MetroParks'}
function amounts(item,assessed,k){
 const lines={}
 for(const [id,list] of Object.entries(item.levies)){
   lines[id]=list.map(([label,...rates])=>[label,Math.round(assessed*Math.round(+rates[k]*1e6)/1e7)/100])
 }
 return lines
}
function render(d,pin,rates){
 const h=d.history||{}, rows=d.taxes.distribution
 const total=sum(rows.map(r=>+r.amount))
 const school=rows.find(r=>r.authority==='Fairfield CSD')
 if(!school||+d.taxes.taxYear!==2025)throw Error()
 const rate=Number(d.table.match(/\bTOTAL:\s+[\d.]+\s+([\d.]+)\s+[\d,.]+\s+Note/i)?.[1])
 const k=rates[2025].rates.findIndex(x=>Math.abs(x-rate)<.00005)
 const annual={},parts={}
 if(k>=0)for(const [y,item] of Object.entries(rates)){
  if(!h[y]?.assessed)continue
  if(item.levies){
   parts[y]=amounts(item,h[y].assessed,k)
   annual[y]=sum(Object.values(parts[y]).flat().map(x=>x[1]))
  }else annual[y]=Math.round(h[y].assessed*item.rates[k]/10)/100
 }
 const valid=parts[2025]&&Math.abs(annual[2025]-total)<.06&&Math.abs(sum(parts[2025][21720].map(x=>x[1]))-school.amount)<.01
 const prior=valid?parts[2024]:null
 const card=(name,v,prev)=>'<section>'+name+'<b>'+money(v)+'</b><em>'+change(v,prev)+'</em></section>'
 let html='<h2>2026 taxes · before credits</h2><p>Based on 2025 values. '+(prior?'Changes compare with estimated 2025 taxes. ':'')+'The amount due after credits and special assessments can differ.</p>'
 html+='<article>'+card('All property taxes',total,prior?annual[2024]:null)+card('Fairfield City Schools · '+(100*school.amount/total).toFixed(2)+'%',+school.amount,prior?sum(prior[21720].map(x=>x[1])):null)+'</article>'
 const identify=s=>/JVSD/i.test(s)?30060:/CSD/i.test(s)?21720:/Twp/i.test(s)?41730:/Fairfield City/i.test(s)?52620:/Library/i.test(s)?61238:/Parks/i.test(s)?61267:/^Butler County$/i.test(s)?10090:0
 html+='<section><h2>Who receives the money?</h2>'+table(prior?['Recipient','2025 est.','2026','Change']:['Recipient','2026'],rows.sort((a,b)=>b.amount-a.amount).map(r=>{
  const id=identify(r.authority),v=+r.amount,p=prior?.[id]?sum(prior[id].map(x=>x[1])):null
  const title=(names[id]||'Other')+'<i style="width:'+100*v/total+'%"></i>'
  return prior?[title,p==null?'?':money(p),money(v),change(v,p).split(' ')[0]]:[title,money(v)]
 }))+'</section>'
 if(valid)for(const id of [41730,52620,21720,10090,30060,61238,61267]){
  if(!parts[2025][id])continue
  const group=arr=>{let a={};for(const [name,v] of arr)a[name]=(a[name]||0)+v;return a}
  const a=group(parts[2025][id]),b=group(prior?.[id]||[])
  html+='<details><summary>'+names[id]+' levy details</summary>'+table(['Purpose / levy year','2025 est.','2026 est.'],Array.from(new Set([...Object.keys(a),...Object.keys(b)])).map(n=>[n,b[n]==null?'–':money(b[n]),a[n]==null?'–':money(a[n])]))+'</details>'
 }
 const appraisal=h[2026]&&h[2025] ? `
 <section class="appraisal">
  <h2>2026 reappraisal · payable in 2027</h2>
  <b>${change(h[2026].market,h[2025].market)}</b>
  <div>Appraised value changed from <strong>${money(h[2025].market)}</strong> to <strong>${money(h[2026].market)}</strong>.</div>
  <p>The change in value alone cannot tell you your next tax bill.</p>
 </section>` : ''
 annual[2025]=total
 const years=valid?Object.keys(annual).reverse():['2025']
 html=appraisal+'<section><label for="pay"><strong>Property tax payment year</strong> </label><select id="pay">'+years.map(y=>'<option value="'+y+'">'+(+y+1)+'</option>').join('')+'</select><div id="past"></div></section><div id="current">'+html+'</div>'
 const shares={2025:+school.amount}
 if(valid){
  for(const key of years){
   const y=Number(key)
   if(y===2025)continue
   // DTE 515 supports levy-by-levy rounding. State totals are effective mills.
   shares[y]=parts[y]?sum(parts[y][21720].map(x=>x[1])):
    Math.round(h[y].assessed*Math.round(rates[y].schoolRates[k]*1e6)/1e7)/100
  }
  html+='<section id="history"><h2>Year-by-year property taxes</h2><p>School tax is included in the gross total. Both are before credits. Years before 2026 are estimates using the prior year’s assessment and assuming the same property class and district.</p>'+
   table(['Pay year','Gross tax','School tax','School change'],years.map(y=>[+y+1,money(annual[y]),money(shares[y]),change(shares[y],shares[y-1])]))+
   '<details><summary>Assessments and total tax changes</summary>'+table(['Pay year','Assessed','Gross tax','Change'],years.map(y=>[+y+1,money(h[y].assessed),money(annual[y]),change(annual[y],annual[y-1])]))+'</details></section>'
 }
 else html+='<p>Only the current county distribution could be verified for this parcel.</p>'
 if(Object.keys(h).length)html+='<details><summary>Appraised value history</summary>'+table(['Tax year','Market value','Change'],Object.keys(h).reverse().map(y=>[y,money(h[y].market),change(h[y].market,h[y-1]?.market)]))+'</details>'
 $('report').innerHTML=html+'<p><a href="https://propertysearch.bcohio.gov/datalets/datalet.aspx?mode=rate_distribution&UseSearch=no&pin='+pin+'&jur=000">Review county distribution</a></p>'
 function updateYear(){
  const y=Number($('pay').value), pay=y+1
  $('current').hidden=y!==2025
  $('past').innerHTML=''
  if(y!==2025){
   let view='<p>Estimated '+pay+' taxes before credits using the '+y+' assessment of '+money(h[y].assessed)+'.</p><article>'+card('All property taxes',annual[y],annual[y-1])+card('Fairfield City Schools · '+(100*shares[y]/annual[y]).toFixed(2)+'%',shares[y],shares[y-1])+'</article>'
   if(parts[y]){
    const list=Object.entries(parts[y]).map(([id,items])=>[names[id],sum(items.map(x=>x[1]))]).sort((a,b)=>b[1]-a[1])
    view+='<h2>Estimated distribution</h2>'+table(['Recipient','Amount','Share'],list.map(([name,v])=>[name,money(v),(100*v/annual[y]).toFixed(2)+'%']))
   }else{
    view+='<p>All other recipients combined · '+money(annual[y]-shares[y])+'</p><p>School estimate uses '+rates[y].schoolRates[k]+' mills per $1,000 of assessed value. Individual levy rounding may differ by cents. <a href="'+rates[y].schoolSource+'">Ohio school rates for '+y+' (Excel)</a> · Fairfield CSD 21720</p>'
   }
   $('past').innerHTML=view
  }
  if($('fy').onchange){$('fy').value=pay;$('fy').onchange()}
 }
 $('pay').onchange=updateYear
 updateYear()

}
let sequence=0,index
const norm=s=>s.toUpperCase().split(',')[0].replace(/[^A-Z0-9]+/g,' ').trim().replace(/ STREET$/,' ST').replace(/ COURT$/,' CT').replace(/ DRIVE$/,' DR').replace(/ ROAD$/,' RD')
function reset(){sequence++;$('choices').replaceChildren();$('report').replaceChildren();$('status').textContent=''}
$('address').oninput=reset
async function lookup(pin,label){
 reset()
 const n=sequence
 $('status').textContent='Checking county records…'
 try{
 const [d,r]=await Promise.all([fetch('https://tri-star-automotive.com/api/butler-tax.php?pin='+pin,{signal:AbortSignal.timeout(30000)}).then(x=>x.json()),data('history')])
 if(n!==sequence)return
 if(!d.ok||d.picked.PIN!==pin)throw Error()
 render(d,pin,r[pin.slice(0,3)])
 $('status').textContent=label+' · '+pin+' · '+(pin.startsWith('A03')?'Fairfield Township':'Fairfield City')
 }catch{if(n===sequence)$('status').textContent='Could not verify this parcel. Try again or use County search below.'}
}
document.querySelector('form').onsubmit=async e=>{
 e.preventDefault();reset()
 const q=norm($('address').value),n=sequence
 if(/^A0[37]\d{11}$/.test(q))return lookup(q,'Parcel')
 if(!/^\d+ [A-Z]/.test(q))return $('status').textContent='Enter a house number and street name.'
 try{
 index??=await data('address_index')
 if(n!==sequence)return
 const matches=Object.entries(index).filter(([,s])=>norm(s).startsWith(q))
 if(matches.length===1)return lookup(...matches[0])
 $('status').textContent=matches.length?'Choose your parcel or type more of the street name.':'No match. Try the house number and street name only.'
 for(const [pin,s] of matches.slice(0,15)){
 const b=document.createElement('button');b.textContent=s+' · '+pin;b.onclick=()=>lookup(pin,s);$('choices').append(b)
 }
 }catch{if(n===sequence)$('status').textContent='Address list unavailable. Try a parcel ID.'}
}
data('fairfield').then(d=>{
 const fy=$('fy')
 for(const y of d.years.reverse())fy.add(new Option('FY '+y,y))
 fy.onchange=()=>{
 const y=+fy.value,items=y===2026?d.generalFund2026:d.uses,total=sum(items.map(x=>x.values[y]))
 $('budget').innerHTML='<p>'+(y===2026?'FY2026 general fund actuals from the district’s August FY2027 forecast. The district groups these costs by expense type, such as salaries and benefits. Earlier years use district-wide expenses by function, such as instruction. The change in report and scope means these totals cannot measure a spending increase or decrease across 2025 and 2026.':'District-wide GAAP expenses by function. FY2026 uses a separate general fund report with different categories.')+'</p><b>'+money(total)+'</b>'+table(['Category','Spending','Share'],items.map(x=>[x.name,money(x.values[y]),(x.values[y]*100/total).toFixed(1)+'%']))
 }
 if($('pay'))fy.value=Number($('pay').value)+1
 fy.onchange()
}).catch(()=>$('budget').textContent='District data unavailable.')
