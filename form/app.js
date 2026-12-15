(() => {
  // ---------- helpers ----------
  const $ = (id) => document.getElementById(id);

  function toNumber(v) {
    if (v == null) return 0;
    const s = String(v).replace(/[$, ]/g, "").trim();
    if (!s) return 0;
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
  }

  function money(n) {
    const x = Number(n) || 0;
    return x.toLocaleString(undefined, { style: "currency", currency: "USD" });
  }

  // ---------- state ----------
  let DATA = null;
  let selectedYear = null;

  // ---------- elements ----------
  const yearSelect = $("yearSelect");
  const perUnitToggle = $("perUnitToggle");
  const unitCount = $("unitCount");
  const perUnitStatus = $("perUnitStatus");

  // Auto-fill (Butler County)
  const autoAddress = $("autoAddress");
  const autoFillBtn = $("autoFillBtn");
  const openAuditorBtn = $("openAuditorBtn");
  const autoStatus = $("autoStatus");

  function setAutoStatus(msg, kind) {
    if (!autoStatus) return;
    autoStatus.textContent = msg || "";
    autoStatus.classList.remove("ok","bad");
    if (kind) autoStatus.classList.add(kind);
  }

  let index, serial=0;
  const countyURL="https://propertysearch.bcohio.gov/";
  const parcelURL=pin=>countyURL+"datalets/datalet.aspx?mode=rate_distribution&UseSearch=no&pin="+pin+"&jur=000&taxyr=2025";
  const norm=s=>s.toUpperCase().replace(/[^A-Z0-9]+/g," ").trim();
  function resetSearch(){
    serial++;
    $("results").replaceChildren();
    $("paste").value=$("notice").textContent="";
    $("import").open=false;
    setAutoStatus("");
  }
  function importTable(text){
    const s=text.toUpperCase().replace(/[$,]/g,"").replace(/\s+/g," ").split("TOTAL TAXES").pop();
    const parts=s.split(/SUB\s*TOTAL\s*:\s*/);
    if(parts.length!==7)throw Error("Copy the entire Current Tax Distribution page with all six Fairfield subtotals.");
    const fields=["taxButlerCounty","taxFairfieldCsd","taxFairfieldCity","taxButlerJvsd","taxMetroParks","taxLibrary"];
    const names=[/BUTLER COUNTY (SENIOR|MENTAL|GENERAL|DEVELOPMENTAL|CHILDREN)/,/FAIRFIELD CSD/,/FAIRFIELD (CITY|TWP|TOWNSHIP)/,/BUTLER COUNTY JVSD/,/METRO PARKS/,/LANE PUBLIC LIBRARY/];
    const amounts={};
    for(let i=0;i<6;i++){
      const j=names.findIndex(re=>re.test(parts[i]));
      const match=parts[i+1].match(/^[\d.]+\s+[\d.]+\s+(\d+(?:\.\d+)?|\.\d+)(?=\s|$)/);
      if(j<0||!match||fields[j] in amounts)throw Error("Unexpected authority or subtotal. Check the parcel or enter amounts manually.");
      amounts[fields[j]]=Number(match[1]);
    }
    const total=Number(parts[6].match(/TOTAL\s*:\s*[\d.]+\s+[\d.]+\s+([\d.]+)/)?.[1]);
    if(!Number.isFinite(total)||Math.abs(Object.values(amounts).reduce((a,b)=>a+b,0)-total)>.011)throw Error("The county total does not reconcile. Please check the table.");
    const county={countyGeneralFund:"GENERAL FUND",countyDd:"DEVELOPMENTAL DISABILITIES",countyMentalHealth:"MENTAL HEALTH",countyChildren:"CHILDREN SERVICES",countySenior:"SENIOR CITIZENS"};
    for(const [id,name] of Object.entries(county)){
      const matches=s.matchAll(new RegExp("BUTLER COUNTY "+name+" (?:[12][0-9]{3} )?[\\d.]+ [\\d.]+ ([\\d.]+)","g"));
      amounts[id]=[...matches].reduce((n,m)=>n+Number(m[1]),0);
    }
    const ok=Math.abs(Object.keys(county).reduce((n,k)=>n+amounts[k],0)-amounts.taxButlerCounty)<.011;
    if(!ok)for(const k of Object.keys(county))delete amounts[k];
    amounts.countyTotalOptional=amounts.taxButlerCounty;
    for(const [id,input] of Object.entries(inputs))if(id!=="annualIncome"&&input)input.value=id in amounts?amounts[id].toFixed(2):"";
    perUnitToggle.checked=false;unitCount.value="";
    onAnyChange();
    return "Imported "+money(total)+" gross, including "+money(amounts.taxFairfieldCsd)+" for Fairfield CSD."+(ok?"":" Enter county detail separately.");
  }
  async function showParcel(pin,address){
    bills.clear();
    const n=++serial;
    for(const [key,input] of Object.entries(inputs))if(input&&key!=="annualIncome")input.value="";
    $("notice").textContent=$("paste").value="";
    onAnyChange();
    const a=document.createElement("a");
    a.href=parcelURL(pin);a.target="_blank";a.rel="noopener";
    a.textContent="Open county distribution ↗  "+address+" · "+pin;
    $("results").replaceChildren(a);
    $("import").open=true;
    setAutoStatus("Parcel found. Open the county link and paste the table below.");
    const local=["127.0.0.1","localhost"].includes(location.hostname);
    try{
      setAutoStatus("Retrieving the county distribution…");
      const r=await fetch(local?"/county/"+pin:"https://tri-star-automotive.com/api/butler-tax.php?pin="+pin,{signal:AbortSignal.timeout(15000)});
      if(!r.ok)throw Error();
      let body;
      if(local)body=await r.text();
      else{
        const result=await r.json();
        if(!result.ok||result.picked?.PIN!==pin||result.taxes?.taxYear!==2025)throw Error();
        body=result.table;
      }
      if(n!==serial)return;
      setAutoStatus(importTable(body),"ok");$("import").open=false;
    }catch{if(n===serial)setAutoStatus("Open the county link and paste the table below.");}
  }
  async function autoFillFromAddress(){
    resetSearch();
    const n=serial,q=norm(autoAddress.value.split(",")[0]);
    if(/^A0[37]\d{11}$/.test(q))return showParcel(q,"Parcel");
    if(!/^\d+ [A-Z0-9]/.test(q))return setAutoStatus("Enter a street number and name, or an A07 or A03 parcel ID.","bad");
    try{
      setAutoStatus("Searching Fairfield addresses…");
      if(!index)index=await (await fetch("./data/address_index.json?v=20261214")).json();
      if(n!==serial)return;
      const matches=Object.entries(index).filter(([,a])=>norm(a).startsWith(q));
      if(matches.length===1)return showParcel(...matches[0]);
      setAutoStatus(matches.length?"Choose a parcel below. Refine the street name if needed.":"No local match. Try the number and street name only, or use County address search.");
      for(const [id,addr] of matches.slice(0,15)){
        const b=document.createElement("button");b.className="btn";b.textContent=addr+" · "+id;
        b.onclick=()=>showParcel(id,addr);$("results").append(b);
      }
    }catch{setAutoStatus("Address index unavailable. Use County address search or a parcel ID.","bad");}
  }
  function estimate(){
    const a=toNumber($("oldVal").value),b=toNumber($("newVal").value);
    const old=a*.35*22.46/1000,cur=b*.35*20/1000;
    $("estimate").textContent=a>0&&b>0?"2025 "+money(old)+" · 2026 projected "+money(cur)+" · Change "+money(cur-old)+" ("+((cur/old-1)*100).toFixed(2)+"%)":"35% of market value × mills ÷ 1,000 · 22.46 mills in 2025 · 20.00 projected in 2026";
  }
  const inputs = {
    taxButlerCounty: $("taxButlerCounty"),
    taxFairfieldCsd: $("taxFairfieldCsd"),
    taxFairfieldCity: $("taxFairfieldCity"),
    taxButlerJvsd: $("taxButlerJvsd"),
    taxMetroParks: $("taxMetroParks"),
    taxLibrary: $("taxLibrary"),

    countyGeneralFund: $("countyGeneralFund"),
    countyDd: $("countyDd"),
    countyMentalHealth: $("countyMentalHealth"),
    countyChildren: $("countyChildren"),
    countySenior: $("countySenior"),
    countyTotalOptional: $("countyTotalOptional"),

    annualIncome: $("annualIncome"),
  };

  const out = {
    totalPropertyTax: $("totalPropertyTax"),
    countyPortionTotal: $("countyPortionTotal"),

    districtSpendingTotal: $("districtSpendingTotal"),
    csdShareTotal: $("csdShareTotal"),

    chipDistrictSpend: $("chipDistrictSpend"),
    chipCitySchoolsShare: $("chipCitySchoolsShare"),
    chipTotalPropertyTax: $("chipTotalPropertyTax"),

    eitYear: $("eitYear"),
    eitMonth: $("eitMonth"),

    refList: $("refList"),
    refLinesTotal: $("refLinesTotal"),
    refCountyItemsTotal: $("refCountyItemsTotal"),

    schoolsTbody: $("schoolsTbody"),
  };

  // ---------- per-unit ----------
  function getPerUnitFactor() {
    const enabled = !!perUnitToggle?.checked;
    const units = Math.round(toNumber(unitCount?.value));
    if (!enabled || !Number.isFinite(units) || units <= 1) return 1;
    return 1 / units;
  }

  function renderPerUnitStatus() {
    if (!perUnitStatus) return;
    const enabled = !!perUnitToggle?.checked;
    const units = Math.round(toNumber(unitCount?.value));
    if (!enabled) {
      perUnitStatus.textContent = "Per-unit factor: Off";
      return;
    }
    if (!Number.isFinite(units) || units <= 1) {
      perUnitStatus.textContent = "Per-unit factor: On (enter units)";
      return;
    }
    perUnitStatus.textContent = `Per-unit factor: 1/${units}`;
  }

  // ---------- load data ----------
  async function loadJson() {
    // Try ./data/fairfield.json first, then fallback to ./fairfield.json
    const paths = ["./data/fairfield.json", "./fairfield.json"];
    let lastErr = null;

    for (const p of paths) {
      try {
        const r = await fetch(p, { cache: "no-store" });
        if (!r.ok) throw new Error(`${p} HTTP ${r.status}`);
        return await r.json();
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error("Could not load fairfield.json");
  }

  // ---------- UI ----------
  function buildYearSelect(years) {
    yearSelect.innerHTML = "";
    years.forEach((y) => {
      const opt = document.createElement("option");
      opt.value = String(y);
      opt.textContent = String(y);
      yearSelect.appendChild(opt);
    });
  }

  function getTaxLines() {
    const lines = [
      { id: "butler", label: "Butler County /", el: inputs.taxButlerCounty, desc: "Countywide services (courts/jail, sheriff functions, some roads & infrastructure, human services/public health, admin)." },
      { id: "csd", label: "Fairfield CSD /", el: inputs.taxFairfieldCsd, desc: "School district tax line. This drives “Your City Schools Share.”" },
      { id: "city", label: "Fairfield City or Township /", el: inputs.taxFairfieldCity, desc: "Local services can include streets/roads, police, fire, EMS/911, parks, admin (structure varies)." },
      { id: "jvsd", label: "Butler County JVSD /", el: inputs.taxButlerJvsd, desc: "Joint vocational school district (career/tech education)." },
      { id: "parks", label: "Metro Parks of Butler County /", el: inputs.taxMetroParks, desc: "MetroParks levy and operations (parks, trails, conservation)." },
      { id: "library", label: "Lane Public Library District /", el: inputs.taxLibrary, desc: "Public library levy and operations." },
    ];

    const amounts = {};
    lines.forEach((x) => (amounts[x.id] = toNumber(x.el.value)));
    return { lines, amounts };
  }

  function getCountyItems() {
    const items = [
      { id: "gf", label: "General Fund", el: inputs.countyGeneralFund, desc: "General county operations and services." },
      { id: "dd", label: "Developmental Disabilities", el: inputs.countyDd, desc: "DDS levy and services." },
      { id: "mh", label: "Mental Health", el: inputs.countyMentalHealth, desc: "Mental health services and programs." },
      { id: "cs", label: "Children Services", el: inputs.countyChildren, desc: "Children Services levy and operations." },
      { id: "sc", label: "Senior Citizens", el: inputs.countySenior, desc: "Senior services levy and programs." },
    ];

    const total = items.reduce((sum, i) => sum + toNumber(i.el.value), 0);
    return { items, total };
  }

  function renderTotals() {
    const f = getPerUnitFactor();
    const { amounts } = getTaxLines();
    const totalLinesParcel = Object.values(amounts).reduce((a, b) => a + b, 0);
    const totalLines = totalLinesParcel * f;

    out.totalPropertyTax.textContent = money(totalLines);
    out.chipTotalPropertyTax.textContent = money(totalLines);

    const { total: countyItemsTotalParcel } = getCountyItems();
    out.countyPortionTotal.textContent = money(countyItemsTotalParcel * f);
  }

  function renderEit() {
    const annual = toNumber(inputs.annualIncome.value);
    const rate = 0.0125;
    const yearly = annual * rate;
    const monthly = yearly / 12;
    out.eitYear.textContent = money(yearly);
    out.eitMonth.textContent = money(monthly);
  }

  function renderBreakdown() {
    const f = getPerUnitFactor();
    const { lines, amounts } = getTaxLines();
    const { items, total: countyItemsTotalParcel } = getCountyItems();

    out.refList.innerHTML = "";

    lines.forEach((x) => {
      const amt = (amounts[x.id] || 0) * f;
      const row = document.createElement("div");
      row.className = "refRow";
      if (x.id === "butler") row.classList.add("countyHighlightRow");

      row.innerHTML = `
        <div class="refLeft">
          <div class="refTitle">${x.label}</div>
          <div class="refDesc">${x.desc}</div>
        </div>
        <div class="refAmt">${money(amt)}</div>
      `;
      out.refList.appendChild(row);
    });

    const sep = document.createElement("div");
    sep.className = "refSep";
    sep.innerHTML = `<div class="refSepTitle">County Portion Only (breakdown of the Butler County line)</div>`;
    out.refList.appendChild(sep);

    items.forEach((ci) => {
      const val = toNumber(ci.el.value) * f;
      const ciRow = document.createElement("div");
      ciRow.className = "refRow countyItemRow";
      ciRow.innerHTML = `
        <div class="refLeft">
          <div class="refTitle">${ci.label}</div>
          <div class="refDesc">${ci.desc}</div>
        </div>
        <div class="refAmt">${money(val)}</div>
      `;
      out.refList.appendChild(ciRow);
    });

    const totalLinesParcel = Object.values(amounts).reduce((a, b) => a + b, 0);
    out.refLinesTotal.textContent = money(totalLinesParcel * f);
    out.refCountyItemsTotal.textContent = money(countyItemsTotalParcel * f);
  }

  function renderSchools() {
    if (!DATA) return;

    const f = getPerUnitFactor();
    const yearKey = String(selectedYear);
    const current=selectedYear===2026;
    const uses=current?DATA.generalFund2026:DATA.uses;
    document.querySelectorAll(".basis").forEach(el=>el.textContent=current?"FY2026 General Fund":"FY"+selectedYear+" district GAAP");
    $("scope").textContent=current?"FY2026 actual General Fund expenditures (forecast line 4.500). Excludes transfers and advances. Earlier years use districtwide GAAP and are not directly comparable.":"Districtwide GAAP expenses.";

    const csdLineParcel = toNumber(inputs.taxFairfieldCsd.value);
    const csdLine = csdLineParcel * f;

    const districtTotal = uses.reduce((sum, u) => sum + toNumber(u?.values?.[yearKey]), 0);
    const safeDistrictTotal = districtTotal > 0 ? districtTotal : 1;

    out.districtSpendingTotal.textContent = money(districtTotal);
    out.csdShareTotal.textContent = money(csdLine);

    out.chipDistrictSpend.textContent = money(districtTotal);
    out.chipCitySchoolsShare.textContent = money(csdLine);

    out.schoolsTbody.innerHTML = "";

    function addRow({ labelHtml, desc, amount, share, isChild = false }) {
      const tr = document.createElement("tr");
      tr.className = isChild ? "childRow" : "";

      tr.innerHTML = `
        <td>
          <div class="catName">${labelHtml}</div>
          <div class="catDesc">${desc || ""}</div>
        </td>
        <td class="num">${money(amount)}</td>
        <td class="num">${money(share)}</td>
      `;
      out.schoolsTbody.appendChild(tr);
    }

    uses.forEach((u) => {
      const amount = toNumber(u?.values?.[yearKey]);
      const share = (amount / safeDistrictTotal) * csdLine;
      const hasChildren = Array.isArray(u.children) && u.children.length > 0;

      addRow({
        labelHtml: hasChildren ? `<span class="caret">▸</span> ${u.name || u.id || "Category"}` : (u.name || u.id || "Category"),
        desc: u.desc || "",
        amount,
        share
      });

      if (hasChildren) {
        u.children.forEach((c) => {
          const cAmount = toNumber(c?.values?.[yearKey]);
          const cShare = (cAmount / safeDistrictTotal) * csdLine;

          addRow({
            labelHtml: `<span class="childIndent"></span>${c.name || c.id || "Detail"}`,
            desc: c.desc || "",
            amount: cAmount,
            share: cShare,
            isChild: true
          });
        });
      }
    });
  }

  const bills = new Map();
  const billFields = Object.keys(inputs).filter(k=>k!=="annualIncome");
  function changePeriod(){
    serial++;
    bills.set(selectedYear,Object.fromEntries(billFields.map(k=>[k,inputs[k].value])));
    selectedYear=Number(yearSelect.value);
    const saved=bills.get(selectedYear);
    for(const k of billFields)inputs[k].value=saved?.[k]??"";
    onAnyChange();
  }
  function onAnyChange() {
    const current=selectedYear===2026;
    document.querySelectorAll(".payYear").forEach(el=>el.textContent=selectedYear);
    $("lookupPanel").hidden=!current;
    $("taxPeriod").textContent="School FY"+selectedYear+" paired with tax year "+(selectedYear-1)+" (payable in "+selectedYear+"). Fiscal and calendar years differ. "+(current?"County lookup shows gross amounts before reductions.":"The county lookup only provides current amounts. Enter the historical amounts from your "+selectedYear+" bill below. Entries stay in this tab until you clear, reload or select a new parcel.");
    for(const k of billFields)inputs[k].placeholder=current?"Enter amount":"Pay "+selectedYear;

    renderPerUnitStatus();
    renderTotals();
    renderEit();
    renderBreakdown();
    renderSchools();
    if(!inputs.taxFairfieldCsd.value.trim()){
      out.chipCitySchoolsShare.textContent=out.csdShareTotal.textContent="No entry";
      out.schoolsTbody.querySelectorAll("tr td:last-child").forEach(td=>td.textContent="—");
    }
    if(!getTaxLines().lines.some(x=>x.el.value.trim())){
      out.totalPropertyTax.textContent=out.chipTotalPropertyTax.textContent=$("refLinesTotal").textContent="No entry";
      out.refList.replaceChildren();
    }
    if(!getCountyItems().items.some(x=>x.el.value.trim())){
      out.countyPortionTotal.textContent=$("refCountyItemsTotal").textContent="No entry";
    }
  }

  function clearAll() {
    bills.clear();
    resetSearch();autoAddress.value=$("oldVal").value=$("newVal").value="";estimate();
    Object.values(inputs).forEach((el) => {
      if (!el) return;
      el.value = "";
    });
    if (perUnitToggle) perUnitToggle.checked = false;
    if (unitCount) unitCount.value = "";
    renderPerUnitStatus();
    onAnyChange();
  }

  function fillExample(which) {
    clearAll();
    resetSearch();autoAddress.value="";setAutoStatus("Example amounts only. These are not a current bill.");
    if (which === "apt72") {
      // Timber Hollow Apartments (parcel totals) — enable per-unit mode with 72 units
      inputs.taxButlerCounty.value = "12354.10";
      inputs.taxFairfieldCsd.value = "56508.66";
      inputs.taxFairfieldCity.value = "15912.32";
      inputs.taxButlerJvsd.value = "3095.70";
      inputs.taxMetroParks.value = "1001.80";
      inputs.taxLibrary.value = "941.10";

      inputs.countyGeneralFund.value = "1603.99";
      inputs.countyDd.value = "3626.85";
      inputs.countyMentalHealth.value = "2010.94";
      inputs.countyChildren.value = "2417.90";
      inputs.countySenior.value = "2694.42";
      inputs.countyTotalOptional.value = "12354.10";

      if (perUnitToggle) perUnitToggle.checked = true;
      if (unitCount) unitCount.value = "72";
    } else {
      // Single-family A07 demo (parcel totals)
      inputs.taxButlerCounty.value = "772.00";
      inputs.taxFairfieldCsd.value = "3066.17";
      inputs.taxFairfieldCity.value = "1095.69";
      inputs.taxButlerJvsd.value = "241.78";
      inputs.taxMetroParks.value = "71.33";
      inputs.taxLibrary.value = "54.77";

      inputs.countyGeneralFund.value = "125.28";
      inputs.countyDd.value = "190.19";
      inputs.countyMentalHealth.value = "133.81";
      inputs.countyChildren.value = "142.51";
      inputs.countySenior.value = "180.21";
      inputs.countyTotalOptional.value = "772.00";

      if (perUnitToggle) perUnitToggle.checked = false;
      if (unitCount) unitCount.value = "";
    }

    inputs.annualIncome.value = "50000";
    onAnyChange();
  }

  function wireEvents() {
    autoAddress.oninput=resetSearch;
    autoAddress.onkeydown=e=>{if(e.key==="Enter")autoFillFromAddress();};
    $("parse").onclick=()=>{serial++;setAutoStatus("");try{$("notice").textContent=importTable($("paste").value);bills.clear();}catch(e){$("notice").textContent=e.message;}};
    $("oldVal").oninput=$("newVal").oninput=estimate;
    yearSelect.addEventListener("change", () => {
      changePeriod();
    });

    Object.values(inputs).forEach((el) => {
      if (!el) return;
      el.addEventListener("input", ()=>{serial++;setAutoStatus("Manual entry");onAnyChange();});
    });

    $("openAuditorBtn")?.addEventListener("click", () => {
      window.open(countyURL+"search/CommonSearch.aspx?mode=ADDRESS", "_blank","noopener");
    });

    autoFillBtn?.addEventListener("click", autoFillFromAddress);

    $("demoHouseBtn")?.addEventListener("click", () => fillExample("house"));
    $("demoAptBtn")?.addEventListener("click", () => fillExample("apt72"));
    $("clearBtn")?.addEventListener("click", clearAll);

    perUnitToggle?.addEventListener("change", onAnyChange);
    unitCount?.addEventListener("input", onAnyChange);
  }

  async function init() {
    DATA = await loadJson();

    const years = Array.isArray(DATA.years) ? DATA.years : [];
    buildYearSelect(years);

    selectedYear = years.length ? years[years.length - 1] : 2024;
    yearSelect.value = String(selectedYear);

    wireEvents();
    onAnyChange();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
