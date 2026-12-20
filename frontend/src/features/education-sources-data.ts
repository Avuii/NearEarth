import type { Language } from "../lib/i18n";
import { tr } from "./shared";
import type { EducationSource } from "../components/education-sources";
import { missions, moonSource, anatomySource } from "./satellite-education-data";

type Source = readonly [titleEn:string,titlePl:string,descriptionEn:string,descriptionPl:string,url:string];
const satellite: Source[] = [
  ["NASA · Earth satellite orbits","NASA · Orbity satelitów Ziemi","Orbital categories, altitude and inclination.","Typy orbit, wysokość i inklinacja.","https://science.nasa.gov/earth/earth-observatory/catalog-of-earth-satellite-orbits/"],
  ["CelesTrak · TLE format","CelesTrak · Format TLE","Meaning of orbital element data and catalog identifiers.","Znaczenie danych elementów orbitalnych i identyfikatorów katalogowych.","https://celestrak.org/columns/v04n03/"],
  ["ESA · Space debris FAQ","ESA · Śmieci kosmiczne","Orbital debris, fragmentation and collision avoidance.","Odłamki orbitalne, rozpad obiektów i unikanie kolizji.","https://www.esa.int/articles/space-debris-faq-frequently-asked-questions"],
  ["CelesTrak · SGP4 tutorial","CelesTrak · Model SGP4","Propagation and verification of orbital estimates.","Propagacja i weryfikacja szacowanych pozycji orbitalnych.","https://celestrak.org/software/tutorials/sgp4.php"],
];
const orbits: Source[] = [
  ["NASA · Orbital parameters","NASA · Parametry orbitalne","Reference planes, orbital elements and types of orbits.","Płaszczyzny odniesienia, elementy orbitalne i typy orbit.","https://science.nasa.gov/learn/basics-of-space-flight/chapter5-1/"],
  ["NASA · Gravity and mechanics","NASA · Grawitacja i mechanika","How gravity and velocity determine orbital motion.","Jak grawitacja i prędkość określają ruch orbitalny.","https://science.nasa.gov/learn/basics-of-space-flight/chapter3-4/"],
  ["NASA · Kepler's laws","NASA · Prawa Keplera","Elliptical orbits and the relation between period and semi-major axis.","Orbity eliptyczne i zależność między okresem a półosią wielką.","https://science.nasa.gov/solar-system/orbits-and-keplers-laws/"],
  satellite[0],satellite[3],
  ["U.S. Standard Atmosphere, 1976","Model atmosfery USA, 1976","Physical reference model for atmospheric properties.","Model referencyjny właściwości fizycznych atmosfery.","https://ntrs.nasa.gov/citations/19770009539"],
];
const weather: Source[] = [
  ["NOAA · Solar flares","NOAA · Rozbłyski słoneczne","Electromagnetic radiation and radio blackouts.","Promieniowanie elektromagnetyczne i zakłócenia radiowe.","https://www.swpc.noaa.gov/phenomena/solar-flares-radio-blackouts"],
  ["NOAA · Coronal mass ejections","NOAA · Koronalne wyrzuty masy","Expanding magnetized plasma from the Sun.","Rozszerzająca się namagnesowana plazma ze Słońca.","https://www.swpc.noaa.gov/phenomena/coronal-mass-ejections"],
  ["NOAA · Geomagnetic storms","NOAA · Burze geomagnetyczne","Disturbances of Earth's magnetosphere and Kp.","Zaburzenia magnetosfery Ziemi i indeks Kp.","https://www.swpc.noaa.gov/phenomena/geomagnetic-storms"],
  ["NOAA · Aurora","NOAA · Zorza polarna","The formation of auroral light in the upper atmosphere.","Powstawanie światła zorzy w górnej atmosferze.","https://www.swpc.noaa.gov/phenomena/aurora"],
  ["NOAA · Space weather phenomena","NOAA · Zjawiska pogody kosmicznej","Overview of space weather and solar particles.","Przegląd pogody kosmicznej i cząstek słonecznych.","https://www.swpc.noaa.gov/phenomena"],
  ["NOAA · R, S and G scales","NOAA · Skale R, S i G","Definitions and severity of radio, radiation and geomagnetic disturbances.","Definicje i poziomy nasilenia zakłóceń radiowych, radiacyjnych i geomagnetycznych.","https://www.swpc.noaa.gov/noaa-scales-explanation"],
];
const asteroid: Source[] = [
  ["NASA JPL · CNEOS","NASA JPL · CNEOS","Near-Earth objects, classifications and close approaches.","Obiekty bliskie Ziemi, klasyfikacje i bliskie przeloty.","https://cneos.jpl.nasa.gov/"],
  ["NASA JPL · Close approaches","NASA JPL · Bliskie przeloty","Reference data for asteroid encounters.","Dane referencyjne o zbliżeniach asteroid.","https://cneos.jpl.nasa.gov/ca/"],
];
export function educationSources(section:string,lang:Language):{sources:EducationSource[];badge:string;description:string} {
  const missionRows: Source[] = missions.map(mission=>[mission.name,mission.name,mission.significance[0],mission.significance[1],mission.url]);
  const rows=section==="satellites"?[...satellite,["NASA · Moon facts","NASA · Fakty o Księżycu","Lunar properties, orbit and rotation.","Właściwości, orbita i obrót Księżyca.",moonSource],["ESA · Anatomy of a spacecraft","ESA · Anatomia statku kosmicznego","Spacecraft subsystems and their roles.","Podsystemy statków kosmicznych i ich funkcje.",anatomySource],...missionRows] as Source[]:section==="space-weather"?weather:section==="orbits"||section==="lab"?orbits:section==="glossary"?[...asteroid,...satellite,...orbits,...weather]:asteroid;
  const unique=[...new Map(rows.map(row=>[row[4],row])).values()];
  return {sources:unique.map(([en,pl,descEn,descPl,url])=>({title:tr(lang,en,pl),text:tr(lang,descEn,descPl),url})),
    badge:section==="space-weather"?"NOAA SWPC":section==="satellites"?"NASA / ESA / CelesTrak":section==="glossary"?"NASA / ESA / NOAA / CelesTrak":"NASA / JPL / CelesTrak",
    description:tr(lang,"Explore the official materials used to explain these scientific concepts.","Poniżej znajdziesz oficjalne materiały rozwijające opisane pojęcia naukowe.")};
}
