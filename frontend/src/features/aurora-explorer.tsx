import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { MapPin, Sparkles } from "lucide-react";
import { Card } from "../components/ui/card";
import type { Language } from "../lib/i18n";
import { weather, numeric } from "./space-weather";
import { ObservationLocationSelector, ObservationMap, auroraValue, makeAuroraGrid, readObservationLocation, sunAltitudeAt, validLocation } from "./observation-location";
import { formatUtc, LoadState, PageTitle, parseUtc, SourceLine, tr, useLoad, linkClass } from "./shared";

type AuroraProduct={"Observation Time":string;"Forecast Time":string;coordinates:[number,number,number][]};
type KpRow={time_tag:string;Kp:string|number|null};

export function AuroraExplorer({lang}:{lang:Language}) {
  const t=(en:string,pl:string)=>tr(lang,en,pl);
  const load=useLoad("aurora",()=>weather<AuroraProduct>("aurora"));
  const kp=useLoad("kp",()=>weather<KpRow[]>("kp"));
  const [location,setLocation]=useState(readObservationLocation);
  const product=load.data?.data;
  const grid=useMemo(()=>product&&Array.isArray(product.coordinates)?makeAuroraGrid(product.coordinates):undefined,[product]);
  const forecastTime=product?parseUtc(product["Forecast Time"]):NaN;
  const valid=validLocation(location);
  const intensity=grid&&valid?auroraValue(grid,Number(location.lat),Number(location.lon)):undefined;
  const solarElevation=valid?sunAltitudeAt(Number(location.lat),Number(location.lon),forecastTime):NaN;
  const kpLatest=kp.data?.data.filter(row=>numeric(row.Kp)!==null&&Number.isFinite(parseUtc(row.time_tag))).sort((a,b)=>parseUtc(a.time_tag)-parseUtc(b.time_tag)).at(-1);
  return <div className="space-y-4">
    <PageTitle title={t("Aurora Explorer","Prognoza zorzy")} description={t("Explore NOAA OVATION forecast intensity in geographic and polar views.","Eksploruj prognozowaną intensywność NOAA OVATION na mapie świata i półkul.")}/>
    <div className="science-workspace">
      <Card className="solar-panel"><div className="flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-semibold"><Sparkles className="size-5 text-emerald-300"/>NOAA OVATION</h2>{load.data&&<span className={"overview-source "+load.data.status}><i/>{load.data.status==="stale"?t("Stale","Nieaktualne"):t("Available","Dostępne")}</span>}</div>
        {!load.data&&<LoadState lang={lang} {...load}/>}
        {grid?.size===0&&<p role="status" className="solar-empty">{t("No valid OVATION grid cells.","Brak poprawnych komórek siatki OVATION.")}</p>}
        <ObservationMap lang={lang} location={location} onChange={setLocation} aurora={grid} forecastTime={Number.isFinite(forecastTime)?forecastTime:undefined}/>
        {product&&<div className="grid gap-2 sm:grid-cols-2"><div className="explorer-stat"><span>{t("Observation time","Czas obserwacji")}</span><strong>{formatUtc(parseUtc(product["Observation Time"]))}</strong></div><div className="explorer-stat"><span>{t("Forecast time","Czas prognozy")}</span><strong>{formatUtc(forecastTime)}</strong></div></div>}
        {load.data&&<SourceLine name="NOAA SWPC · OVATION" source={load.data} lang={lang}/>}
      </Card>
      <Card className="solar-panel"><h2 className="flex items-center gap-2 font-semibold"><MapPin className="size-4 text-cyan-300"/>{t("Will I see the aurora?","Czy zobaczę zorzę?")}</h2><ObservationLocationSelector lang={lang} location={location} onChange={setLocation}/>
        <div className="explorer-stat"><span>{t("Local modeled intensity","Lokalna intensywność modelowa")}</span><strong>{intensity===undefined?"—":intensity+" / 100"}</strong><span>{t("Nearest valid geographic cell","Najbliższa poprawna komórka geograficzna")}</span></div>
        <div className="explorer-stat"><span>{t("Sun elevation at forecast time","Wysokość Słońca w czasie prognozy")}</span><strong>{Number.isFinite(solarElevation)?solarElevation.toFixed(1)+"°":"—"}</strong><span>{Number.isFinite(solarElevation)?solarElevation<-18?t("Astronomical night","Noc astronomiczna"):solarElevation<0?t("Twilight","Zmierzch"):t("Daylight","Dzień"):t("Forecast time unavailable","Czas prognozy niedostępny")}</span></div>
        <div className="explorer-stat"><span>{t("Latest planetary Kp","Ostatni planetarny Kp")}</span><strong>{kpLatest?.Kp??"—"}</strong>{kpLatest&&<span>{formatUtc(parseUtc(kpLatest.time_tag))}</span>}</div>
        {kp.data&&<SourceLine name="NOAA SWPC · Kp" source={kp.data} lang={lang}/>}
        <p className="text-sm text-muted-foreground">{t("The model value refers to the geographic grid cell. Darkness, cloud cover and local obstruction affect visibility. Cloud observations are unavailable here.","Wartość modelowa dotyczy komórki geograficznej. Ciemność nieba, zachmurzenie i przeszkody wpływają na widoczność. Dane o zachmurzeniu są tutaj niedostępne.")}</p>
        <Link className={linkClass+" text-sm"} to="/education/space-weather">{t("Aurora, magnetosphere and Kp","Zorza, magnetosfera i Kp")}</Link>
      </Card>
    </div>
    <p className="text-xs text-muted-foreground">{t("Latest OVATION forecast only. The map preserves measured geographic grid cells, wraps longitude at the antimeridian and leaves invalid values transparent.","Dostępna jest najnowsza prognoza OVATION. Mapa zachowuje komórki siatki geograficznej, zawija długość na antypołudniku i pozostawia niepoprawne wartości przezroczyste.")}</p>
  </div>;
}
