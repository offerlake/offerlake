const $ = id => document.getElementById(id);
const fields = ["q","level","category","country","age","mode","sort"];
const fold = s => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"");
const size = 30;
let query = new URLSearchParams(location.search);
let saved = new Set();
let jobs = [];
let today;
try {
  saved = new Set(JSON.parse(localStorage.getItem("offerlake-saved") || "[]"));
  document.documentElement.classList.toggle("dark",localStorage.getItem("theme") === "dark");
} catch { /* Browsers may disable local storage. */ }

$("toggle").onclick = () => {
  const dark = document.documentElement.classList.toggle("dark");
  try { localStorage.setItem("theme",dark ? "dark" : "light"); } catch {}
};
function update(key,value) {
  if (value) query.set(key,value);
  else query.delete(key);
  if (key !== "page") query.delete("page");
  if (location.protocol !== "file:") {
    history.replaceState(null,"",location.pathname + (query.size ? "?" + query : ""));
  }
  render();
}
function toggle(key,value) {
  update(key,query.get(key) === value ? "" : value);
}
$("saved").onclick = () => toggle("saved","1");
$("reset").onclick = () => {
  query = new URLSearchParams();
  update("q","");
};
document.querySelectorAll("[data-filter]").forEach(btn => {
  btn.onclick = () => toggle(btn.dataset.filter,btn.dataset.value);
});
for (const key of fields) {
  $(key).oninput = e => update(key,e.target.value);
}
const age = job => Math.max(0,(Date.parse(today)-Date.parse(job.added))/86400000);
const number = n => n.toLocaleString("en-US");

function render() {
  const get = k => query.get(k) || "";
  for (const key of fields) $(key).value = get(key);
  document.querySelectorAll("[data-filter]").forEach(btn => {
    btn.setAttribute("aria-pressed",get(btn.dataset.filter) === btn.dataset.value);
  });
  document.querySelectorAll(".filters select").forEach(s => s.classList.toggle("active",!!s.value));
  $("savedCount").textContent = number(saved.size);
  $("saved").setAttribute("aria-pressed",!!get("saved"));
  const words = fold(get("q")).split(/\s+/);
  const results = jobs.filter(j =>
    (!get("saved") || saved.has(j.id)) && (!get("pfe") || j.pfe) &&
    (!get("age") || age(j)<Number(get("age"))) &&
    ["country","category","level","mode"].every(k => !get(k) || j[k]===get(k)) &&
    words.every(w => j.search.includes(w))
  );
  if (get("sort")==="company") results.sort((a,b)=>a.company.localeCompare(b.company));
  if (get("sort")==="direct") results.sort((a,b)=>Number(b.direct)-Number(a.direct));
  $("count").textContent = number(results.length) + (get("saved") ? " saved" : "") + (results.length===1?" role":" roles");
  const pages = Math.max(1,Math.ceil(results.length/size));
  const page = Math.max(1,Math.min(parseInt(get("page"),10)||1,pages));
  const list = $("jobs");
  list.replaceChildren();
  for (const row of results.slice((page-1)*size,page*size)) {
    const item = $("listing").content.cloneNode(true);
    const el = s => item.querySelector(s);
    const initial = el(".initial");
    initial.textContent = Array.from(row.company)[0].toUpperCase();
    const hue = Array.from(row.company).reduce((n,c)=>n+c.codePointAt(0),0)*31%360;
    initial.style.background = "hsl("+hue+" 52% 93%)";
    initial.style.color = "hsl("+hue+" 60% 26%)";
    el("strong").textContent = row.company;
    el(".when").textContent = (age(row) ? age(row)+"d ago" : "Today")+" · "+row.source;
    el("h3 a").textContent = row.title;
    for(const a of item.querySelectorAll("a")) a.href=row.url;
    el(".apply").setAttribute("aria-label","Apply for "+row.title+" at "+row.company);
    el(".location span").textContent = row.location;
    for(const tag of [row.pfe?"PFE · Internship":row.level,row.category,row.mode,row.salary,
                      row.deadline?"Closes "+row.deadline:""]) {
      if (!tag) continue;
      const span = document.createElement("span");
      span.textContent = tag;
      if (tag.includes(row.level)) span.className = "type";
      el(".tags").append(span);
    }
    const save = el(".save");
    save.setAttribute("aria-pressed", saved.has(row.id));
    save.setAttribute("aria-label",(saved.has(row.id)?"Unsave ":"Save ")+row.title);
    save.onclick = () => {
      if (saved.has(row.id)) saved.delete(row.id);
      else saved.add(row.id);
      try { localStorage.setItem("offerlake-saved",JSON.stringify([...saved])); } catch {}
      const before = Array.from(list.querySelectorAll(".save")).indexOf(save);
      render();
      (list.querySelectorAll(".save")[before] || $("saved")).focus({preventScroll:true});
    };
    list.append(item);
  }
  if (!results.length) {
    const p = document.createElement("p");
    p.className="empty";
    p.textContent=get("saved") && !saved.size ? "Use the bookmark on a role to save it on this device." : "No matches. Try a broader search or reset the filters.";
    list.append(p);
  }
  $("pages").replaceChildren();
  if (pages>1) {
    for(const [name,pos] of [["Previous",page-1],["Next",page+1]]) {
      const button=document.createElement("button");
      button.textContent=name;
      button.disabled=pos<1 || pos>pages;
      button.onclick=()=>{update("page",pos);$("bar").scrollIntoView({block:"center"});};
      $("pages").append(button);
      if (name==="Previous") $("pages").append("Page "+page+" of "+pages);
    }
  }
}
async function start(){
  const embedded = $("snapshot");
  const data = embedded ? JSON.parse(embedded.textContent) : await (await fetch("data/listings.json")).json();
  jobs = data.filter(j=>/^https?:\/\//i.test(j.url));
  today = new Date().toISOString().slice(0,10);
  const countries = new Set(jobs.map(j=>j.country).filter(c=>c&&c!=="Unspecified"));
  $("status").textContent = number(jobs.length)+" roles  ·  "+countries.size+" countries  ·  Latest "+(jobs[0]?.added||"pending");
  for(const job of jobs) job.search=fold([job.title,job.location,job.company,job.country,job.category,job.source,job.contract].join(" "));
  for(const k of ["level","category","country","mode"]){
    for(const v of [...new Set(jobs.map(j=>j[k]).filter(Boolean))].sort()) $(k).add(new Option(v,v));
  }
  render();
}
start().catch(()=>{$("status").textContent="Unable to load listings. Please reload or browse on GitHub.";});
