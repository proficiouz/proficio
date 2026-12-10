import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  CalendarCheck,
  FileCheck2,
  MessageCircle,
  Sparkles,
  Star,
  Wallet,
} from "lucide-react";
import {
  getFormatter,
  getTranslations,
  setRequestLocale,
} from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Reveal } from "@/components/marketing/reveal";
import { CountUp } from "@/components/marketing/count-up";
import { HeroPicker } from "@/components/marketing/hero-picker";
import { TeachersCarousel } from "@/components/marketing/teachers-carousel";
import type { TeacherProfile } from "@/components/marketing/teacher-card";
import {
  getGalleryImages,
  getLatestArticles,
  getTeachersPublic,
} from "@/lib/public-api";
import { CENTER } from "@/lib/config";

const COURSES = [
  { key: "general", label: "A1 → C1", theme: "course-card--blue" },
  { key: "ielts", label: "IELTS", theme: "course-card--yellow" },
  { key: "multilevel", label: "B2 / C1", theme: "course-card--cream" },
  { key: "sat", label: "SAT", theme: "course-card--navy" },
] as const;
const FEATURES = [
  { key: "attendance", Icon: CalendarCheck },
  { key: "points", Icon: Star },
  { key: "tests", Icon: FileCheck2 },
  { key: "payments", Icon: Wallet },
] as const;

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, format, articles, galleryImages] = await Promise.all([
    getTranslations("marketing"),
    getFormatter(),
    getLatestArticles(3),
    getGalleryImages(),
  ]);
  const teachersFallback =
    galleryImages.length === 0 ? await getTeachersPublic() : [];
  const teachers: TeacherProfile[] =
    galleryImages.length > 0
      ? galleryImages.map((g) => {
          const [name, ...rest] = (g.label || "").split(/\s+[—–-]\s+/);
          return {
            id: g.id,
            name: name || t("teachersDefaultName"),
            achievement: rest.join(" · "),
            photoUrl: g.image,
            profileUrl: g.link,
          };
        })
      : teachersFallback.map((teacher) => ({
          id: teacher.id,
          name: teacher.name,
          title: teacher.specialty,
          achievement: teacher.achievement,
          photoUrl: teacher.photoUrl,
          profileUrl: teacher.socialUrl,
        }));

  return (
    <>
      <section className="home-hero">
        <div className="site-container pt-10 pb-20 sm:pt-20 sm:pb-28 lg:pt-24">
          <HeroPicker />
          <a
            href="#courses"
            className="hero-scroll mt-16 inline-flex items-center gap-3 text-sm font-medium sm:mt-20"
          >
            <span className="flex size-10 items-center justify-center rounded-full border border-current">
              <ArrowDown className="size-4" />
            </span>
            {t("exploreCourses")}
          </a>
        </div>
      </section>

      <section className="stats-strip border-y-2 border-fg">
        <div className="site-container grid grid-cols-3 divide-x divide-fg/20 py-8 sm:py-10">
          {[
            { value: 500, suffix: "+", key: "statsStudents" },
            { value: 20, suffix: "+", key: "statsTeachers" },
            { value: 4, suffix: "", key: "statsCourses" },
          ].map((stat) => (
            <div key={stat.key} className="px-2 text-center">
              <p className="text-4xl font-extrabold tracking-tighter sm:text-6xl">
                <CountUp end={stat.value} suffix={stat.suffix} />
              </p>
              <p className="mt-2 text-xs font-medium sm:text-base">
                {t(stat.key)}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section id="courses" className="section-paper scroll-mt-24">
        <div className="site-container section-space">
          <Reveal>
            <SectionHeading
              number="01"
              eyebrow={t("navCourses")}
              title={t("coursesTitle")}
              subtitle={t("coursesSubtitle")}
            />
          </Reveal>
          <div className="mt-12 grid gap-5 md:grid-cols-2 lg:mt-16">
            {COURSES.map((course, i) => (
              <Reveal key={course.key} delay={i * 75} className="h-full">
                <Link
                  href="/register"
                  className={`course-card group ${course.theme}`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <span className="rounded-full border border-current px-3 py-1.5 text-xs font-semibold">
                      {t(`courseList.${course.key}.tag`)}
                    </span>
                    <span className="text-sm font-medium">0{i + 1}</span>
                  </div>
                  <div aria-hidden="true" className="course-art">
                    {course.label}
                    <span className="course-art-orbit" />
                  </div>
                  <div className="relative z-10 flex items-end justify-between gap-5">
                    <div>
                      <h3 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
                        {t(`courseList.${course.key}.name`)}
                      </h3>
                      <p className="mt-3 max-w-sm text-sm leading-relaxed opacity-80 sm:text-base">
                        {t(`courseList.${course.key}.desc`)}
                      </p>
                    </div>
                    <span className="course-arrow">
                      <ArrowUpRight className="size-6" />
                      <span className="sr-only">{t("startLearning")}</span>
                    </span>
                  </div>
                </Link>
              </Reveal>
            ))}
          </div>
          <Reveal>
            <p className="mt-8 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-sm text-fg-muted">
              {t("courseHelp")}{" "}
              <Link
                href="/demo"
                className="inline-flex items-center gap-1 font-semibold text-fg underline underline-offset-4"
              >
                {t("tryDemo")}
                <ArrowUpRight className="size-4" />
              </Link>
            </p>
          </Reveal>
        </div>
      </section>

      <section id="teachers" className="scroll-mt-24">
        <div className="site-container section-space">
          <Reveal>
            <SectionHeading
              number="02"
              eyebrow={t("navTeachers")}
              title={t("teachersTitle")}
              subtitle={t("teachersSubtitle")}
            />
          </Reveal>
          <Reveal delay={100}>
            {teachers.length > 0 ? (
              <div className="mt-10">
                <TeachersCarousel teachers={teachers} />
              </div>
            ) : (
              <div className="teachers-intro mt-12 grid gap-8 md:grid-cols-[1.1fr_1fr] md:items-center">
                <div aria-hidden="true" className="teacher-letter-art">
                  <span>Aa</span>
                    <span className="teacher-art-tag">{t("teacherArtLabel")}</span>
                  <Sparkles className="teacher-spark size-12 sm:size-16" />
                </div>
                <div className="p-3 sm:p-8">
                  <MessageCircle className="mb-6 size-10" />
                  <h3 className="text-3xl font-bold tracking-tight sm:text-4xl">
                    {t("teacherIntroTitle")}
                  </h3>
                  <p className="mt-5 max-w-md leading-relaxed text-fg-muted">
                    {t("teacherIntroText")}
                  </p>
                  <p className="mt-3 text-sm text-fg-muted">
                    {t("teachersEmpty")}
                  </p>
                  <a
                    href={CENTER.telegram}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="editorial-link mt-8"
                  >
                    {t("meetTeam")}
                    <ArrowUpRight className="size-5" />
                  </a>
                </div>
              </div>
            )}
          </Reveal>
        </div>
      </section>

      <section id="why" className="section-ink scroll-mt-24">
        <div className="site-container section-space">
          <Reveal>
            <SectionHeading
              number="03"
              eyebrow={t("navWhy")}
              title={t("whyTitle")}
              subtitle={t("whySubtitle")}
            />
          </Reveal>
          <div className="mt-12 grid gap-x-12 sm:grid-cols-2 lg:mt-16">
            {FEATURES.map(({ key, Icon }, i) => (
              <Reveal key={key} delay={i * 80}>
                <div className="benefit-row group flex gap-5 border-t border-current/25 py-8 sm:py-10">
                  <span className="benefit-icon">
                    <Icon className="size-6" />
                  </span>
                  <div>
                    <p className="mb-3 text-xs font-medium opacity-50">
                      0{i + 1}
                    </p>
                    <h3 className="text-xl font-bold tracking-tight sm:text-2xl">
                      {t(`features.${key}Title`)}
                    </h3>
                    <p className="mt-3 max-w-md text-sm leading-relaxed opacity-70 sm:text-base">
                      {t(`features.${key}Text`)}
                    </p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
          <Reveal>
            <div className="mt-8 flex flex-col justify-between gap-5 rounded-3xl border border-current/25 p-6 sm:flex-row sm:items-center sm:p-8">
              <p className="text-xl font-semibold tracking-tight">
                {t("platformTitle")}
              </p>
              <Link href="/login" className="editorial-link shrink-0">
                {t("openPlatform")}
                <ArrowUpRight className="size-5" />
              </Link>
            </div>
          </Reveal>
        </div>
      </section>

      <section id="news" className="section-paper scroll-mt-24">
        <div className="site-container section-space">
          <Reveal>
            <div className="flex flex-wrap items-end justify-between gap-8">
              <SectionHeading
                number="04"
                eyebrow={t("journalLabel")}
                title={t("newsTitle")}
                subtitle={t("newsSubtitle")}
              />
              <Link href="/news" className="editorial-link">
                {t("allNews")}
                <ArrowUpRight className="size-5" />
              </Link>
            </div>
          </Reveal>
          {articles.length > 0 ? (
            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {articles.map((article, i) => (
                <Reveal key={article.id} delay={i * 80} className="h-full">
                  <Link
                    href={`/news/${article.id}`}
                    className="news-card group"
                  >
                    <div
                      aria-hidden="true"
                      className={`news-art news-art--${i % 3}`}
                    >
                      <span>0{i + 1}</span>
                      <ArrowUpRight className="size-12" />
                    </div>
                    <div className="flex flex-1 flex-col p-6">
                      <div className="flex flex-wrap gap-2 text-xs font-medium text-fg-muted">
                        {article.category && <span>{article.category} ·</span>}
                        <time dateTime={article.createdAt}>
                          {format.dateTime(new Date(article.createdAt), {
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                          })}
                        </time>
                      </div>
                      <h3 className="mt-4 line-clamp-2 text-2xl font-bold tracking-tight">
                        {article.title}
                      </h3>
                      <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-fg-muted">
                        {article.body}
                      </p>
                      <span className="mt-auto flex items-center gap-2 pt-6 text-sm font-semibold">
                        {t("readArticle")}
                        <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                      </span>
                    </div>
                  </Link>
                </Reveal>
              ))}
            </div>
          ) : (
            <Reveal delay={100}>
              <div className="mt-12 flex flex-col justify-between gap-8 rounded-3xl border-2 border-fg bg-bg-subtle p-8 sm:flex-row sm:items-center sm:p-12">
                <div>
                  <p className="text-2xl font-bold tracking-tight sm:text-3xl">
                    {t("newsEmptyTitle")}
                  </p>
                  <p className="mt-3 max-w-lg text-fg-muted">
                    {t("newsEmptyText")}
                  </p>
                </div>
                <a
                  href={CENTER.telegram}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="editorial-link shrink-0"
                >
                  {t("followNews")}
                  <ArrowUpRight className="size-5" />
                </a>
              </div>
            </Reveal>
          )}
        </div>
      </section>

      <section className="section-yellow">
        <div className="site-container section-space">
          <Reveal>
            <div className="flex flex-col justify-between gap-10 lg:flex-row lg:items-end">
              <div>
                <p className="section-eyebrow mb-6">
                  <span className="size-2 rounded-full bg-current" />
                  {t("nextStep")}
                </p>
                <h2 className="max-w-3xl text-5xl leading-[1.05] font-extrabold tracking-[-0.055em] sm:text-7xl lg:text-8xl">
                  {t("ctaTitle")}
                </h2>
                <p className="mt-6 max-w-xl text-base leading-relaxed sm:text-lg">
                  {t("ctaSubtitle")}
                </p>
              </div>
              <Link
                href="/register"
                className="pill-button pill-button--ink self-start lg:shrink-0"
              >
                {t("startLearning")}
                <ArrowUpRight className="size-5" />
              </Link>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}

function SectionHeading({
  number,
  eyebrow,
  title,
  subtitle,
}: {
  number: string;
  eyebrow: string;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="max-w-3xl">
      <p className="section-eyebrow">
        <span className="mr-3 opacity-50">/{number}</span>
        {eyebrow}
      </p>
      <h2 className="mt-6 text-4xl leading-[1.06] font-extrabold tracking-[-0.05em] sm:text-6xl lg:text-7xl">
        {title}
      </h2>
      <p className="mt-5 max-w-xl text-base leading-relaxed opacity-70 sm:text-lg">
        {subtitle}
      </p>
    </div>
  );
}
