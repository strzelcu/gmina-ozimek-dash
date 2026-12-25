import { useEffect, useState } from "react";
import { Download, ExternalLink, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import PszokCard from "./PszokCard";
import SourceLink from "./SourceLink";
import {
  fractionEmoji, fractions, polishDay, relativeDay, upcomingCollectionsForCoverage, wasteFractionLabel, wasteSortingTitle,
  type Fraction, type WasteSchedule, type wasteScheduleWeeks,
} from "../lib/waste";
import type { Locality } from "../lib/locality";

export const formatWasteDate = (date: string, includeYear = false) => new Intl.DateTimeFormat("pl-PL", {
  weekday: "long", day: "numeric", month: "long", year: includeYear ? "numeric" : undefined, timeZone: "Europe/Warsaw",
}).format(new Date(date + "T12:00:00Z"));
const shortDate = (date: string) => new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Warsaw" }).format(new Date(date + "T12:00:00Z"));

export function useWasteDay() {
  const [today, setToday] = useState(polishDay);
  useEffect(() => {
    const update = () => setToday(polishDay());
    const timer = window.setInterval(update, 30000);
    document.addEventListener("visibilitychange", update);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", update); };
  }, []);
  return today;
}

type WasteWeek = ReturnType<typeof wasteScheduleWeeks>[number];

export function WastePickupFractions({ pickupFractions }: { pickupFractions: readonly Fraction[] }) {
  return <ul className="waste-pickup-fractions" role="list">
    {pickupFractions.map(fraction => <li key={fraction}>{wasteFractionLabel(fraction)}</li>)}
  </ul>;
}

function Schedule({ week, today, calendarLabelId, showCoverage, weeklyFractions, upcoming }: {
  week: WasteWeek; today: string; calendarLabelId?: string; showCoverage: boolean; weeklyFractions?: ReadonlySet<Fraction>;
  upcoming?: ReturnType<typeof upcomingCollectionsForCoverage>;
}) {
  const { schedule, active, collections: reminders } = week;
  const remainingFractions = (Object.keys(fractions) as Fraction[]).filter(fraction => !weeklyFractions?.has(fraction));
  const heading = calendarLabelId ? schedule.coverage : `Rejon ${schedule.region} · ${schedule.coverage}`;
  return <article className="waste-subsection" aria-labelledby={calendarLabelId}>
    <div className="section-heading waste-area">
      {(!calendarLabelId || showCoverage) && <h3>{heading}</h3>}
      <a className="source-link" href={schedule.sourceUrl} target="_blank" rel="noreferrer">Harmonogram gminy (PDF)<ExternalLink size={12} aria-hidden="true" /></a>
    </div>
    {(active || reminders.length > 0) && <>
      <p className="section-context"><strong>Wywozy w ciągu najbliższych 7 dni</strong></p>
      {reminders.map(entry => <div className="waste-next" key={entry.date}><div>
        <span className="pill good">{relativeDay(entry.date, today)}</span>
        <h4><time dateTime={entry.date}>{formatWasteDate(entry.date)}</time></h4>
        <WastePickupFractions pickupFractions={entry.fractions} />
      </div></div>)}
      {!reminders.length && <p className="section-message">Brak wywozów w ciągu najbliższych 7 dni.</p>}
    </>}
    {upcoming && remainingFractions.length > 0 && <ul className="waste-fractions">{remainingFractions.map(fraction => {
      const entry = upcoming.find(item => item.fractions.includes(fraction));
      const date = entry && <time dateTime={entry.date}>{formatWasteDate(entry.date, entry.date.slice(0, 4) !== today.slice(0, 4))}</time>;
      return <li key={fraction}><span className="waste-fraction-icon" aria-hidden="true">{fractionEmoji[fraction]}</span><div>
        <strong>{fractions[fraction]}</strong>
        {entry ? <>
          {entry.schedule === schedule ? date : <SourceLink href={entry.schedule.sourceUrl}>{date}</SourceLink>}
          <span>{relativeDay(entry.date, today)}</span>
        </> : <span>Brak potwierdzonego terminu</span>}
      </div></li>;
    })}</ul>}
    <div className="card-foot"><span>{shortDate(schedule.validFrom)} – {shortDate(schedule.validUntil)} · Zweryfikowano {shortDate(schedule.verifiedAt)}</span></div>
  </article>;
}

export default function WasteSection({ waste, today, weeks }: { waste: Locality["waste"]; today: string; weeks: WasteWeek[] }) {
  const visible = weeks.length ? weeks : waste.schedules.map(schedule => ({ schedule, active: false, collections: [] }));
  const showCoverage = new Set(visible.map(({ schedule }) => schedule.coverage)).size > 1;
  const weeklyFractionsByCoverage = new Map<string, Set<Fraction>>();
  const cardSchedules = new Map<string, WasteSchedule>();
  for (const { schedule, active, collections } of weeks) {
    if (active || !cardSchedules.has(schedule.coverage)) cardSchedules.set(schedule.coverage, schedule);
    const shown = weeklyFractionsByCoverage.get(schedule.coverage) ?? new Set<Fraction>();
    for (const { fractions: pickup } of collections) pickup.forEach(fraction => shown.add(fraction));
    weeklyFractionsByCoverage.set(schedule.coverage, shown);
  }
  const calendars = new Map(waste.schedules.filter(schedule => schedule.calendarFile && today <= schedule.validUntil)
    .map((schedule, index) => [schedule, `waste-calendar-${index + 1}`] as const));
  return <section id="waste-details" className="card waste-section" aria-labelledby="waste-title">
    <div className="section-heading"><h2 id="waste-title"><Trash2 size={20} aria-hidden="true" />Wywóz odpadów</h2>
      <a className="source-link" href={waste.sourceUrl} target="_blank" rel="noreferrer">Wykaz gminy<ExternalLink size={12} aria-hidden="true" /></a>
    </div>
    <p className="section-context">Zabudowa jednorodzinna</p>
    {!weeks.length && <p className="error-note" role="status">Brak aktualnego harmonogramu w dashboardzie. Sprawdź wykaz gminy.</p>}
    {weeks.length > 0 && <p className="waste-reminder">Wystaw pojemniki lub worki do <strong>6:00 rano</strong> w dniu odbioru.</p>}
    {calendars.size > 0 && <div className="waste-calendars">
      <ul className="waste-downloads">
        {Array.from(calendars, ([schedule, labelId]) => (
          <li className="waste-download" key={schedule.calendarFile}>
            <div id={labelId}>
              <h3>Rejon {schedule.region} · {schedule.coverage}</h3>
              <p>{shortDate(schedule.validFrom)} – {shortDate(schedule.validUntil)} · Wersja z {shortDate(schedule.verifiedAt)}</p>
            </div>
            <Button asChild variant="outline">
              <a href={`${import.meta.env.BASE_URL}${schedule.calendarFile}`} aria-describedby={labelId} download>
                <Download size={16} aria-hidden="true" />Pobierz harmonogram (.ics)
              </a>
            </Button>
          </li>
        ))}
      </ul>
    </div>}
    {visible.map(week => <Schedule
      key={`${week.schedule.region}:${week.schedule.coverage}:${week.schedule.validFrom}`} week={week} today={today}
      calendarLabelId={calendars.get(week.schedule)} showCoverage={showCoverage}
      weeklyFractions={weeklyFractionsByCoverage.get(week.schedule.coverage)}
      upcoming={cardSchedules.get(week.schedule.coverage) === week.schedule
        ? upcomingCollectionsForCoverage(waste.schedules, week.schedule.coverage, today) : undefined}
    />)}
    {waste.sortingGuides?.length ? <section className="waste-sorting" aria-labelledby="waste-sorting-title">
      <h3 id="waste-sorting-title">{wasteSortingTitle}</h3>
      <ul role="list">
        {waste.sortingGuides.map(({ label, url }) => <li key={url}><SourceLink href={url}>{label}</SourceLink></li>)}
      </ul>
    </section> : null}
    {waste.pszok && <PszokCard point={waste.pszok} />}
  </section>;
}
