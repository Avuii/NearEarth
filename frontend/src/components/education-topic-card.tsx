import { ExternalLink } from "lucide-react";
import type { Language } from "../lib/i18n";
import { EducationIllustration, type IllustrationId } from "../features/education-illustrations";

export function EducationTopicCard({lang,id,label,title,description,source,sourceLabel}: {
  lang: Language; id: IllustrationId; label?: string; title: string; description: string; source?: string; sourceLabel: string;
}) {
  return <article className="education-topic-card flex min-w-0 flex-col gap-3 rounded-2xl border border-white/10 bg-gradient-to-b from-[#101316] to-[#080a0d] p-4 transition duration-200 hover:-translate-y-0.5 hover:border-cyan-300/25 motion-reduce:transform-none">
    <EducationIllustration id={id} label={title} lang={lang}/>
    {label&&<p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-300/80">{label}</p>}
    <h2 className="font-semibold leading-snug text-foreground">{title}</h2>
    <p className="flex-1 text-sm leading-relaxed text-muted-foreground">{description}</p>
    {source&&<a href={source} target="_blank" rel="noreferrer" className="mt-1 inline-flex w-fit items-center gap-2 rounded-full border border-white/10 bg-black/30 px-3 py-1.5 text-xs text-cyan-200 transition hover:border-cyan-300/30 hover:bg-cyan-300/10">
      <ExternalLink className="h-3.5 w-3.5"/>{sourceLabel}
    </a>}
  </article>;
}
