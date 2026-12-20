import { ExternalLink } from "lucide-react";
import { Badge } from "./ui/badge";
import { Card } from "./ui/card";
import type { Language } from "../lib/i18n";

export type EducationSource = { title: string; text: string; url: string };
export function EducationSources({lang, sources, badge, title, description}: {
  lang: Language; sources: EducationSource[]; badge: string; title?: string; description?: string;
}) {
  return <Card className="overflow-hidden border-white/10 bg-black/70 p-6 backdrop-blur-xl">
    <div className="mb-5">
      <Badge variant="secondary" className="mb-3"><ExternalLink className="h-3.5 w-3.5"/>{badge}</Badge>
      <h2 className="text-xl font-semibold tracking-tight">{title??(lang==="pl"?"Oficjalne źródła edukacyjne":"Official learning sources")}</h2>
      {description&&<p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">{description}</p>}
    </div>
    <div className="grid gap-4 md:grid-cols-2">{sources.map(source=><a key={source.url} href={source.url} target="_blank" rel="noreferrer" className="group rounded-2xl border border-white/10 bg-white/[0.035] p-4 transition hover:-translate-y-0.5 hover:border-cyan-300/25 hover:bg-white/[0.055] motion-reduce:transform-none">
      <div className="mb-2 flex items-center justify-between gap-3"><p className="font-medium">{source.title}</p><ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:text-cyan-300"/></div>
      <p className="text-sm leading-relaxed text-muted-foreground">{source.text}</p>
    </a>)}</div>
  </Card>;
}
