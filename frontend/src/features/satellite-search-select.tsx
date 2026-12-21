import { useRef, useState } from "react";
import { Search } from "lucide-react";
import type { Language } from "../lib/i18n";
import { getCatalog } from "./satellite-api";
import { satelliteGroups } from "./satellite-groups";
import type { Elements } from "./orbits";
import { tr } from "./shared";

export function SatelliteGroupSelect({group,onChange,lang,label}:{group:string;onChange:(group:string)=>void;lang:Language;label?:string}) {
  return <select className="lab-select" aria-label={label??tr(lang,"CelesTrak group","Grupa CelesTrak")} value={group} onChange={event=>onChange(event.target.value)}>{satelliteGroups.map(([key,en,pl])=><option key={key} value={key}>{tr(lang,en,pl)}</option>)}</select>;
}
export function SatelliteSearchSelect({group,lang,onSelect,label}:{group:string;lang:Language;onSelect:(object:Elements,group:string)=>void;label:string}) {
  const [query,setQuery]=useState("");
  const [results,setResults]=useState<Elements[]>([]);
  const [open,setOpen]=useState(false);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState(false);
  const version=useRef(0);
  const search=async()=>{
    const term=query.trim();if(!term)return;
    const token=++version.current;
    setOpen(true);setLoading(true);setError(false);setResults([]);
    try{const response=await getCatalog(new URLSearchParams({group,q:term,size:"20"}).toString());if(version.current===token)setResults(response.items);}
    catch{if(version.current===token)setError(true);}
    finally{if(version.current===token)setLoading(false);}
  };
  return <div className="relative min-w-0"><div className="flex gap-1"><input className="explorer-input" type="search" maxLength={100} value={query} placeholder={tr(lang,"Name or NORAD ID","Nazwa lub NORAD ID")} aria-label={label} onChange={event=>{setQuery(event.target.value);setOpen(false);++version.current;}} onKeyDown={event=>{if(event.key==="Enter"){event.preventDefault();void search();}if(event.key==="Escape")setOpen(false);}}/><button type="button" className="lab-view-button" aria-label={tr(lang,"Search satellite catalog","Szukaj w katalogu satelitów")} onClick={()=>void search()}><Search className="size-4"/></button></div>
    {open&&<div className="explorer-results">{loading?<p role="status">{tr(lang,"Searching…","Wyszukiwanie…")}</p>:error?<p role="status">{tr(lang,"Catalog unavailable","Katalog niedostępny")}</p>:!results.length?<p role="status">{tr(lang,"No results in the selected group","Brak wyników w wybranej grupie")}</p>:results.map(item=><button type="button" key={item.noradId} onClick={()=>{onSelect(item,group);setOpen(false);setQuery("");}}>{item.name}<span>NORAD {item.noradId} · {item.regime}</span></button>)}</div>}
  </div>;
}
