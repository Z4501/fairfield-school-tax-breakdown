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
   annual[y]=y>=2024?sum(Object.values(parts[y]).flat().map(x=>x[1])):Math.round(h[y].assessed*item.rates[k]/10)/100
  }else annual[y]=Math.round(h[y].assessed*item.rates[k]/10)/100
 }
 const valid=parts[2025]&&Math.abs(annual[2025]-total)<.06&&Math.abs(sum(parts[2025][21720].map(x=>x[1]))-school.amount)<.01
 const appraisal=h[2026]&&h[2025] ? `
 <section class="appraisal">
  <h2>2026 reappraisal · payable in 2027</h2>
  <b>${change(h[2026].market,h[2025].market)}</b>
  <div>Appraised value changed from <strong>${money(h[2025].market)}</strong> to <strong>${money(h[2026].market)}</strong>.</div>
  <p>The change in value alone cannot tell you your next tax bill.</p>
 </section>` : ''
 const identify=s=>/JVSD/i.test(s)?30060:/CSD/i.test(s)?21720:/Twp/i.test(s)?41730:/Fairfield City/i.test(s)?52620:/Library/i.test(s)?61238:/Parks/i.test(s)?61267:/^Butler County$/i.test(s)?10090:0
 const actual=Object.fromEntries(rows.map(r=>[identify(r.authority),+r.amount]))
 annual[2025]=total
 const years=valid?Object.keys(annual).reverse().map(Number):[2025]
 const shares={},byYear={}
 for(const y of years){
  const split=parts[y]
  byYear[y]=y===2025?actual:split?Object.fromEntries(Object.entries(split).map(([id,a])=>[id,sum(a.map(x=>x[1]))])):{21720:Math.round(h[y].assessed*Math.round(rates[y].schoolRates[k]*1e6)/1e7)/100}
  if(y<2024)byYear[y][21720]=Math.round(h[y].assessed*Math.round(rates[y].schoolRates[k]*1e6)/1e7)/100
  shares[y]=byYear[y][21720]
 }
 const options=years.map(y=>'<option value="'+y+'">'+(y+1)+'</option>').join('')
 let html=appraisal+'<section id="comparison"><h2>Compare property taxes</h2><div class="pickers">'+
 (years.length>1?'<label>From <select id="from">'+options+'</select></label>':'')+
 '<label>'+(years.length>1?'To':'Payment year')+' <select id="pay">'+options+'</select></label></div>'+
 '<div id="changeReport" aria-live="polite"></div></section>'
 if(valid){
  html+='<section id="history"><h2>Year-by-year property taxes</h2><p>Fairfield City Schools tax is included in the gross total. Both are before credits. Years before 2026 are estimates using the prior year’s assessment and assuming the same property class and district.</p>'+
   table(['Pay year','Gross tax','School tax','School change'],years.map(y=>[+y+1,money(annual[y]),money(shares[y]),change(shares[y],shares[y-1])]))+
   '<details><summary>Assessments and total tax changes</summary>'+table(['Pay year','Assessed','Gross tax','Change'],years.map(y=>[+y+1,money(h[y].assessed),money(annual[y]),change(annual[y],annual[y-1])]))+'</details></section>'
 }
 else html+='<p>Only the current county distribution could be verified for this parcel.</p>'
 if(Object.keys(h).length)html+='<details><summary>Appraised value history</summary>'+table(['Tax year','Market value','Change'],Object.keys(h).reverse().map(y=>[y,money(h[y].market),change(h[y].market,h[y-1]?.market)]))+'</details>'
 $('report').innerHTML=html+'<p><a href="https://propertysearch.bcohio.gov/datalets/datalet.aspx?mode=rate_distribution&UseSearch=no&pin='+pin+'&jur=000">Review county distribution</a></p>'
 const cents=n=>Math.round(n*100)/100||0
 function updateYear(){
  const y=Number($('pay').value),pay=y+1
  const a=$('from')?Number($('from').value):y
  const both=a!==y
  const header=title=>both?[title,a+1,pay,'Change']:[title,pay]
  const line=(name,x,z)=>both?[name,money(x),money(z),'<span class="'+(cents(z-x)>0?'up':cents(z-x)<0?'down':'')+'">'+change(cents(z),cents(x)).split(' ')[0]+'</span>']:[name,money(z)]
  const other=t=>cents(annual[t]-shares[t])
  const card=(label,v,p)=>'<div>'+label+'<b>'+money(v)+'</b>'+(both?'<em>'+change(cents(v),cents(p))+'</em>':'')+'</div>'
  let view='<p>Payment years · gross taxes before credits and special assessments. 2026 uses the county distribution. Earlier amounts are estimates.</p>'+
   '<article>'+card(pay+' total',annual[y],annual[a])+card('Fairfield City Schools · '+(100*shares[y]/annual[y]).toFixed(2)+'%',shares[y],shares[a])+'</article>'
  const full=parts[y]&&parts[a]&&valid
  const ids=Object.keys(byYear[y]).sort((i,j)=>byYear[y][j]-byYear[y][i])
  const split=full?ids.filter(i=>i!=='21720').map(i=>line(names[i],byYear[a][i],byYear[y][i])):[]
  if(full){
   const residual=t=>cents(annual[t]-sum(Object.values(byYear[t])))
   if(residual(a)||residual(y))split.push(line('Rounding',residual(a),residual(y)))
   if(both){
    const differences=ids.map(id=>[id,cents(byYear[y][id]-byYear[a][id])]).sort((x,z)=>Math.abs(z[1])-Math.abs(x[1]))
    const scale=Math.max(1,...differences.map(x=>Math.abs(x[1])))
    view+='<h2>What changed?</h2><div class="bars">'+differences.map(([id,v])=>
     '<div><span>'+names[id]+'</span><div class="track"><i class="'+(v<0?'minus':'plus')+'" style="width:'+Math.abs(v)*50/scale+'%"></i></div><strong class="'+(v<0?'down':v>0?'up':'')+'">'+(v>0?'+':'')+money(v)+'</strong></div>'
    ).join('')+'</div>'
   }
  }
  view+='<h2>Where the money goes</h2>'+table(header('Recipient'),[line('Fairfield City Schools',shares[a],shares[y]),...split,line('<strong>All except FCSD</strong>',other(a),other(y)),line('<strong>Total tax</strong>',annual[a],annual[y])])
  if(both)view+='<p class="summary">From '+(a+1)+' to '+pay+', Fairfield City Schools '+direction(shares[y]-shares[a])+' and all other recipients together '+direction(other(y)-other(a))+'.</p>'
  if(!full&&valid)view+='<p>Only the school allocation is available for one or both years.</p>'
  if(full){
   view+='<h2>Levy details</h2><p>Estimated before credits. Same-year levies with the same name are grouped. A change in name or levy year can appear as two separate rows.</p>'
   for(const id of ids){
    const group=(list,purpose=false)=>{const g={};for(const [label,v] of list){
      const n=purpose?label.replace(/^\d{4} /,'').replace(/BOND .*/,'BOND'):label
      g[n]=(g[n]||0)+v
    }return g}
    const start=group(parts[a][id]),end=group(parts[y][id])
    const labels=[...new Set([...Object.keys(start),...Object.keys(end)])]
    const x=group(parts[a][id],true),z=group(parts[y][id],true)
    const purposes=[...new Set([...Object.keys(x),...Object.keys(z)])]
    const purposeTable=table(header('Purpose'),purposes.map(n=>line(n,x[n]||0,z[n]||0)))
    const delta=cents(byYear[y][id]-byYear[a][id])
    const badge=both?(delta>0?'+':'')+money(delta):money(byYear[y][id])
    view+='<details><summary>'+names[id]+'<span>'+badge+'</span></summary><p>'+pay+' share of total tax · '+(100*byYear[y][id]/annual[y]).toFixed(2)+'%</p>'+purposeTable+'<details><summary>Individual levy years</summary>'+table(header('Levy'),labels.map(n=>line(n,start[n]||0,end[n]||0)))+'</details></details>'
   }
  }
  if(valid)view+='<details><summary>How these numbers are calculated</summary><p>Each payment year uses the previous year’s assessed value. Estimates assume the same taxing district and property class throughout. Each effective mill costs $1 per $1,000 assessed. Published rates have different precision. Differences between rounded levy estimates and the gross total are shown separately. Levy years identify the levy, not the year paid. A change can reflect both new values and rate changes.</p>'+table(header('Property'),[line('Appraised',h[a].market,h[y].market),line('Assessed',h[a].assessed,h[y].assessed)])+[...new Set([a,y])].map(t=>'<p>Tax year '+t+' · '+rates[t].rates[k]+' total mills · <a href="'+rates[t].schoolSource+'">'+rates[t].schoolRates[k]+' school mills (Excel)</a> · <a href="'+rates[t].levySource+'">All levies (Excel)</a></p>').join('')+'</details>'
  $('changeReport').innerHTML=view
  if($('fy').onchange){$('fy').value=pay;$('fy').onchange()}
 }
 function direction(delta){
  delta=cents(delta)
  return delta===0?'stayed the same':(delta>0?'increased':'decreased')+' by <strong>'+money(Math.abs(delta))+'</strong>'
 }
 if($('from')){
  $('from').value=years.includes(2021)?2021:years.at(-1)
  $('from').onchange=updateYear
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
