import type { AIForwardedMessage, AIRequest, AIResponse, IAIService } from './types';
import { backendMode } from '@/data/repositories';
import { ApiAIAdapter } from './apiAdapter';

/**
 * MockAIAdapter — functional rule-based «معلم هوشمند» used until the real
 * AI backend lands. It answers in Persian using ONLY the permission-scoped
 * context bundle — never repository data directly — so it doubles as the
 * reference implementation of what the future engine will receive.
 */
export class MockAIAdapter implements IAIService {
  async chat(request: AIRequest): Promise<AIResponse> {
    const { context } = request;
    const forwarded = context.forwarded;
    const text = normalize(request.text);
    const role = context.user.role;

    // 0) Forwarded messenger content is the strongest signal — summarize it.
    if (forwarded.length > 0 || /خلاصه|forward|فوروارد/.test(text)) {
      return this.summarizeForwarded(forwarded, context);
    }
    if (/سلام|درود|hello|hi\b/.test(text)) return this.greeting(context);
    if (/تکلیف|تکالیف|homework|assignment/.test(text)) return this.assignments(context);
    if (/نمره|کارنامه|میانگین|grade|نمرات/.test(text)) return this.grades(context);
    if (/آزمون|امتحان|quiz|exam/.test(text)) return this.exams(context);
    // Phase 7 — school intelligence intents precede generic matchers.
    if (/تحلیل مدرسه|وضعیت مدرسه|آمار مدرسه|عملکرد مدرسه|school (analytics|performance|status)|تحلیل عملکرد مدرسه/.test(text)) {
      return this.schoolIntel(context);
    }
    if (/مداخله|intervention/.test(text)) return this.interventions(context);
    if (/نیازمند|حمایت|risk|early warning|هشدار/.test(text) && context.analytics) {
      return this.riskSummary(context);
    }
    // Phase 6 intents precede generic «برنامه/کلاس» matchers —
    // «برنامه‌ی مطالعه» contains «برنامه» but means the study plan.
    if (/برنامه‌ی مطالعه|برنامه مطالعه|study plan|پلان|امروز چه بخوانم|امروز چی بخونم/.test(text)) {
      return this.studyPlan(context);
    }
    if (/تمرین|سؤال تمرینی|سوال تمرینی|practice/.test(text)) {
      return this.practice(context);
    }
    if (/نمی‌فهمم|نمی فهمم|گیج شدم|اشتباه|confus|don't understand|نمی‌دونم/.test(text)) {
      return this.struggle(context);
    }
    if (/سطح یادگیری|level|ارزیابی|assessment/.test(text)) {
      return this.level(context);
    }
    if (/توضیح|explain|یعنی چی|یعنی چه/.test(text)) {
      return this.explain(context, text);
    }
    if (/برنامه|ساعت|schedule/.test(text)) return this.schedule(context);
    if (/منبع|جزوه|resource|کتاب/.test(text)) return this.resources(context);
    if (/کلاس|class/.test(text)) return this.classes(context);
    if (/عملکرد|performance|پیشرفت/.test(text) && role === 'teacher') {
      return this.teacherPerformance(context);
    }
    if (/مهلت|deadline|سررسید/.test(text)) return this.deadlines(context);
    if (/کمک|help|راهنما/.test(text)) return this.help();
    return this.fallback(context);
  }

  private greeting(ctx: AIRequest['context']): AIResponse {
    return {
      text: `سلام ${ctx.user.displayName}! من «معلم هوشمند» هستم.\n\nمی‌توانم درباره‌ی تکالیف، نمرات، آزمون‌ها، برنامه‌ی درسی و منابع آموزشی راهنماییت کنم. همین‌طور می‌توانی پیام‌های گفت‌وگوها را برایم فوروارد کنی تا خلاصه یا تحلیلشان کنم.`,
      suggestions: ['تکالیف من را بگو', 'نمراتم را نشان بده', 'آزمون‌های پیش‌رو'],
    };
  }

  private assignments(ctx: AIRequest['context']): AIResponse {
    const open = ctx.education.openAssignments;
    if (open.length === 0)
      return { text: 'در حال حاضر تکلیف بازی برایت ثبت نشده است. 🎉', suggestions: ['برنامه درسی من', 'منابع آموزشی'] };
    const lines = open.slice(0, 8).map((a) => {
      const due = a.dueAt ? ` — مهلت: ${faDate(a.dueAt)}` : '';
      return `• ${a.title} (${a.className})${due}`;
    });
    const overdue = open.filter((a) => a.status === 'سررسید گذشته').length;
    return {
      text: `این ${faNum(open.length)} تکلیف باز داری${overdue ? ` که ${faNum(overdue)} موردش از مهلت گذشته` : ''}:\n\n${lines.join('\n')}`,
      suggestions: ['نزدیک‌ترین مهلت تحویل کِی است؟', 'آزمون‌های من'],
    };
  }

  private grades(ctx: AIRequest['context']): AIResponse {
    const g = ctx.education;
    if (ctx.user.role === 'student') {
      if (g.myGrades.length === 0)
        return { text: 'هنوز نمره‌ای برایت ثبت نشده است.', suggestions: ['تکالیف من را بگو'] };
      const recent = g.myGrades.slice(0, 5);
      const lines = recent.map(
        (e) => `• ${e.title}: ${faNum(e.score)}/${faNum(e.maxScore)}`,
      );
      const avg = g.gradeAveragePercent != null ? `\n\nمیانگین کلی: ${faNum(g.gradeAveragePercent)}٪` : '';
      return {
        text: `آخرین نمراتت:\n\n${lines.join('\n')}${avg}`,
        suggestions: ['تکالیف من را بگو', 'برنامه درسی من'],
      };
    }
    // Non-student roles: show their own authorized grade entries if any.
    if (g.myGrades.length === 0)
      return { text: 'برای نقش تو نمره‌ی دانش‌آموزی در دسترس نیست.', suggestions: ['عملکرد کلاس‌ها', 'تکالیف'] };
    return { text: `میانگین نمرات ثبت‌شده: ${faNum(g.gradeAveragePercent ?? 0)}٪` };
  }

  private exams(ctx: AIRequest['context']): AIResponse {
    const exams = ctx.education.upcomingExams;
    if (exams.length === 0)
      return { text: 'آزمون فعالی در برنامه نیست.', suggestions: ['برنامه درسی', 'تکالیف من'] };
    const lines = exams.slice(0, 8).map((e) => {
      const when = e.scheduledAt ? ` — ${faDate(e.scheduledAt)}` : '';
      return `• ${e.title} (${e.className})${when} — ${faNum(e.questionCount)} سؤال`;
    });
    return { text: `آزمون‌ها و آزمونک‌های پیش‌رو:\n\n${lines.join('\n')}` };
  }

  private schedule(ctx: AIRequest['context']): AIResponse {
    const classes = ctx.education.classes;
    if (classes.length === 0) return { text: 'کلاسی برایت ثبت نشده است.' };
    const lines = classes.slice(0, 8).map((c) => `• ${c.name} — پایه ${c.gradeLevel} (${faNum(c.studentCount)} نفر)`);
    return {
      text: `کلاس‌های تو:\n\n${lines.join('\n')}\n\nبرای برنامه‌ی هفتگی دقیق به بخش «برنامه» در ماژول آموزش مراجعه کن.`,
      suggestions: ['تکالیف من', 'منابع آموزشی'],
    };
  }

  private resources(ctx: AIRequest['context']): AIResponse {
    const n = ctx.education.resourcesCount;
    return {
      text: `در حال حاضر ${faNum(n)} منبع آموزشی در دسترس است. می‌توانی در ماژول «منابع» بر اساس پایه و درس جست‌وجو کنی.`,
      suggestions: ['برنامه درسی من'],
    };
  }

  private classes(ctx: AIRequest['context']): AIResponse {
    const classes = ctx.education.classes;
    if (classes.length === 0) return { text: 'هنوز کلاسی به حسابت متصل نشده است.' };
    const lines = classes.slice(0, 8).map((c) => `• ${c.name} — ${c.gradeLevel} ${c.field} (${faNum(c.studentCount)} نفر)`);
    return { text: `کلاس‌های متصل به حساب تو:\n\n${lines.join('\n')}` };
  }

  private teacherPerformance(ctx: AIRequest['context']): AIResponse {
    const perf = ctx.education.classPerformance ?? [];
    if (perf.length === 0) return { text: 'هنوز داده‌ای برای تحلیل عملکرد کلاس‌ها وجود ندارد.' };
    const lines = perf.map((p) => {
      const avg = p.averageScore != null ? ` — میانگین ${faNum(p.averageScore)}٪` : '';
      return `• ${p.className}: ${faNum(p.submissions)} ارسال (${faNum(p.graded)} تصحیح‌شده)${avg}`;
    });
    return {
      text: `خلاصه‌ی عملکرد کلاس‌های تو:\n\n${lines.join('\n')}\n\nبرای جزئیات هر دانش‌آموز به دفتر نمرات مراجعه کن.`,
      suggestions: ['تکالیف', 'آزمون‌ها'],
    };
  }

  private deadlines(ctx: AIRequest['context']): AIResponse {
    const dated = ctx.education.openAssignments
      .filter((a) => a.dueAt)
      .sort((a, b) => new Date(a.dueAt!).getTime() - new Date(b.dueAt!).getTime());
    if (dated.length === 0) return { text: 'تکلیفی با مهلت مشخص وجود ندارد.' };
    const next = dated.slice(0, 3);
    const lines = next.map((a) => `• ${a.title} — ${faDate(a.dueAt!)}`);
    return { text: `نزدیک‌ترین مهلت‌های تحویل:\n\n${lines.join('\n')}` };
  }

  private summarizeForwarded(
    forwarded: AIForwardedMessage[],
    ctx: AIRequest['context'],
  ): AIResponse {
    if (forwarded.length === 0)
      return { text: 'محتوایی برای خلاصه‌سازی فوروارد نشده است. چند پیام را انتخاب و برایم بفرست.', suggestions: ['کمک'] };
    const senders = new Set(forwarded.map((m) => m.senderName));
    const convos = new Set(forwarded.map((m) => m.conversationTitle).filter(Boolean));
    const sample = forwarded
      .slice(0, 3)
      .map((m) => `${m.senderName}: «${truncate(m.text, 120)}»`)
      .join('\n');
    const parts = [
      `این ${faNum(forwarded.length)} پیام فورواردشده از ${faNum(senders.size)} نفر${convos.size ? ` در «${[...convos].join('»، «')}»` : ''} دریافت شد.`,
      forwarded.length > 3 ? `نمونه:\n${sample}\n…` : `محتوا:\n${sample}`,
      'اگر سؤالی درباره‌ی این پیام‌ها داری بپرس — مثلاً «خلاصه کن»، «موضوع اصلی چیست؟» یا «اقدام لازم چیست؟».',
    ];
    void ctx;
    return { text: parts.join('\n\n'), suggestions: ['خلاصه کن', 'اقدام لازم چیست؟', 'تکالیف من'] };
  }

  // ---- Phase 6: personalized teaching intents ----

  private learning(ctx: AIRequest['context']) {
    return ctx.learning;
  }

  private studyPlan(ctx: AIRequest['context']): AIResponse {
    const l = this.learning(ctx);
    const tasks = l?.nextTasks ?? [];
    if (tasks.length === 0) {
      return {
        text: 'فعلاً برنامه‌ی مطالعه‌ی فعالی نداری. از بخش «یادگیری» در فضای آموزشی می‌توانی بر اساس نقاط ضعف و مهلت‌ها یک برنامه بسازی.',
        suggestions: ['برنامه بساز', 'نقاط ضعفم را بگو', 'تمرین بده'],
      };
    }
    const lines = tasks.slice(0, 5).map(
      (t) => `• ${t.date} — ${t.title}${t.plannedMinutes ? ` (${faNum(t.plannedMinutes)} دقیقه)` : ''}`,
    );
    return {
      text: `قدم‌های بعدی برنامه‌ی مطالعه‌ات (${l?.dailyMinutes ?? 45} دقیقه در روز):\n\n${lines.join('\n')}\n\nمی‌توانی بگویی «تمرین بده» تا برای نقاط ضعف سؤال تمرینی بسازم.`,
      suggestions: ['تمرین بده', 'نقاط ضعفم', 'توضیح ساده‌تر'],
    };
  }

  private practice(ctx: AIRequest['context']): AIResponse {
    const l = this.learning(ctx);
    const targets = l?.weakTopics.length
      ? l.weakTopics.slice(0, 2).map((t) => t.topic)
      : l?.weaknesses.length
        ? l.weaknesses
        : [];
    if (targets.length === 0) {
      return {
        text: 'برای ساختن سؤال تمرینی به داده‌ی بیشتری نیاز دارم. وقتی چند نمره ثبت شود، تمرین‌ها را بر اساس نقاط ضعف واقعی‌ات می‌سازم — فعلاً می‌توانی از بخش «منابع» جزوه بخوانی.',
        suggestions: ['برنامه‌ی مطالعه‌ام', 'سطح یادگیری‌ام'],
      };
    }
    // Honest mock: template practice prompts, clearly centred on real weak topics.
    const lines = targets.map(
      (t, i) => `${faNum(i + 1)}. ${t}: یک سؤال تشریحی کن که مفهوم را با مثال نشان دهد و پاسخ را خودت بررسی کن.`,
    );
    return {
      text: `تمرین‌های پیشنهادی بر اساس نقاط ضعف شناسایی‌شده‌ات:\n\n${lines.join('\n')}\n\nپاسخ‌هایت را بفرست تا قدم‌به‌قدم بررسی کنم — هدفم این است که خودت به جواب برسی، نه اینکه فقط جواب نهایی را بگیری.`,
      suggestions: ['برنامه‌ی مطالعه‌ام', 'توضیح ساده‌تر'],
    };
  }

  private struggle(ctx: AIRequest['context']): AIResponse {
    const l = this.learning(ctx);
    const style = l?.explanationStyle ?? 'simple';
    const difficulty = l?.difficulty ?? 2;
    const remembered = this.memoryNote(ctx);
    return {
      text: `اشکالی ندارد — هر کس گاهی گیر می‌کند. بیا ساده‌تر پیش برویم.\n\n• سبک فعلی توضیح: ${style === 'simple' ? 'ساده' : style === 'step_by_step' ? 'مرحله‌به‌مرحله' : style === 'example' ? 'مثال‌محور' : style === 'practice' ? 'تمرین‌محور' : 'پیشرفته'} (سطح ${faNum(difficulty)}/۵)\n• اگر بگویی «ساده‌تر» یا «با مثال»، همان مبحث را با آن روش دوباره توضیح می‌دهم.\n${remembered ? `\n• چیزی که به خاطر سپرده‌ام: ${remembered}\n` : ''}\nکدام مبحث یا سؤال را می‌خواهی؟`,
      suggestions: ['ساده‌تر توضیح بده', 'با مثال', 'تمرین بده'],
    };
  }

  /** Compact recall line from ranked long-term memories (personalization). */
  private memoryNote(ctx: AIRequest['context']): string {
    const mems = (ctx.memory ?? []).filter((m) => m.category !== 'rolling_summary').slice(0, 2);
    return mems.map((m) => m.content).join(' | ');
  }

  private level(ctx: AIRequest['context']): AIResponse {
    const l = this.learning(ctx);
    if (!l) {
      return { text: 'ارزیابی سطح یادگیری فقط برای دانش‌آموزان فعال است.', suggestions: ['کمک'] };
    }
    if (l.overallPercent == null) {
      return {
        text: 'هنوز داده‌ی کافی برای ارزیابی سطح وجود ندارد — با ثبت اولین نمرات، سطح هر درس با شفافیت محاسبه می‌شود.',
        suggestions: ['برنامه‌ی مطالعه‌ام', 'کمک'],
      };
    }
    const parts = [
      l.weaknesses.length ? `نقاط ضعف: ${l.weaknesses.join('، ')}` : 'نقطه‌ی ضعف مشخصی ثبت نشده',
      l.strengths.length ? `نقاط قوت: ${l.strengths.join('، ')}` : '',
      l.insufficientData.length ? `درس‌های با داده‌ی ناکافی: ${l.insufficientData.join('، ')}` : '',
    ].filter(Boolean);
    return {
      text: `میانگین کلی فعلی‌ات: ${faNum(l.overallPercent)}٪\n\n${parts.join('\n')}\n\nاین ارزیابی فقط بر اساس نمرات واقعی ثبت‌شده است و با پیشرفتت به‌روز می‌شود.`,
      suggestions: ['تمرین بده', 'برنامه‌ی مطالعه‌ام'],
    };
  }

  private explain(ctx: AIRequest['context'], rawText: string): AIResponse {
    const l = this.learning(ctx);
    // Detect an explicit style request in the user's words.
    const style = /ساده|مبتدی/.test(rawText)
      ? 'ساده'
      : /مرحله/.test(rawText)
        ? 'مرحله‌به‌مرحله'
        : /مثال/.test(rawText)
          ? 'با مثال'
          : /تمرین/.test(rawText)
            ? 'با تمرین'
            : /پیشرفته/.test(rawText)
              ? 'پیشرفته'
              : l?.explanationStyle === 'simple'
                ? 'ساده'
                : l?.explanationStyle === 'step_by_step'
                  ? 'مرحله‌به‌مرحله'
                  : l?.explanationStyle === 'example'
                    ? 'با مثال'
                    : l?.explanationStyle === 'practice'
                      ? 'با تمرین'
                      : 'پیشرفته';
    const topic = l?.weakTopics[0]?.topic ?? l?.weaknesses[0] ?? 'مبحث درسی';
    const remembered = this.memoryNote(ctx);
    return {
      text: `حتماً — این توضیح را به سبک «${style}» برای «${topic}» ارائه می‌دهم.${remembered ? ` (بر اساس چیزی که به خاطر دارم: ${remembered})` : ''} (در نسخه‌ی Mock پاسخ‌ها قالبی هستند؛ با اتصال سرویس واقعی، توضیح کامل و مرحله‌به‌مرحله تولید می‌شود.)\n\nبرای پاسخ دقیق‌تر، مبحث یا سؤال دقیق را بنویس.`,
      suggestions: ['تمرین بده', 'سطح یادگیری‌ام', 'برنامه‌ی مطالعه‌ام'],
    };
  }

  // ---- Phase 7: school intelligence ----

  private schoolIntel(ctx: AIRequest['context']): AIResponse {
    const a = ctx.analytics;
    if (!a) {
      return {
        text: 'تحلیل‌های مدرسه فقط برای کادر آموزشی (معلم، معاون و مدیر) در دسترس است. اگر دسترسی داری، از بخش «تحلیل» در نوار کناری استفاده کن.',
        suggestions: ['کمک'],
      };
    }
    const scopeFa = a.scope === 'school' ? 'کل مدرسه' : 'کلاس‌های تو';
    const facts = [
      `دامنه‌ی داده: ${scopeFa} • ${faNum(a.classCount)} کلاس • ${faNum(a.studentCount)} دانش‌آموز`,
      `رکوردهای نمره: ${faNum(a.gradedCount)} • میانگین کلی: ${a.avgPercent != null ? faNum(Math.round(a.avgPercent)) + '٪' : 'بدون داده'}`,
      `تکالیف: ${faNum(a.assignmentCount)} • آزمون‌ها: ${faNum(a.examCount)} • نرخ تحویل تکالیف: ${a.submissionRate != null ? faNum(Math.round(a.submissionRate)) + '٪' : 'بدون داده'}`,
    ];
    if (a.topSubjects.length) {
      facts.push(
        'درس‌های قوی‌تر: ' + a.topSubjects.slice(0, 3).map((s) => `${s.subject} (${faNum(Math.round(s.avgPercent ?? 0))}٪)`).join('، '),
      );
    }
    if (a.weakSubjects.length) {
      facts.push(
        'درس‌های ضعیف‌تر: ' + a.weakSubjects.map((s) => `${s.subject} (${faNum(Math.round(s.avgPercent ?? 0))}٪)`).join('، '),
      );
    }
    facts.push(
      `هشدارهای حمایت: ${faNum(a.riskCounts.high)} اولویت‌بالا، ${faNum(a.riskCounts.attention)} نیازمند توجه${a.riskCounts.insufficientData ? `، ${faNum(a.riskCounts.insufficientData)} با داده‌ی ناکافی` : ''}`,
    );
    facts.push(`مداخله‌های باز: ${faNum(a.openInterventions)}`);

    const observations: string[] = [];
    if (a.weakSubjects.length) {
      observations.push('مشاهده‌ی آماری: برخی درس‌ها میانگین زیر ۶۰٪ دارند؛ بررسی تکالیف و آزمون‌های همان درس پیشنهاد می‌شود.');
    }
    if (a.submissionRate != null && a.submissionRate < 70) {
      observations.push('نرخ تحویل تکالیف پایین است؛ پیگیری مهلت‌ها و دلیل عدم تحویل می‌تواند مؤثر باشد.');
    }
    if (a.riskCounts.high + a.riskCounts.attention > 0) {
      observations.push('تعداد دانش‌آموزان نیازمند توجه قابل‌توجه است؛ ثبت مداخله‌ی آموزشی در بخش «تحلیل» پیشنهاد می‌شود.');
    }
    if (observations.length === 0) {
      observations.push('مشاهده‌ی آماری خاصی از داده‌های فعلی استخراج نشد.');
    }
    observations.push('این پاسخ بر اساس داده‌های واقعی داشبورد تحلیل است (دوره: همه‌ی زمان‌ها)؛ جزئیات در بخش «تحلیل» در دسترس است.');

    return {
      text: `خلاصه‌ی هوش مدرسه (${scopeFa}):\n\nحقایق آماری:\n${facts.map((f) => `• ${f}`).join('\n')}\n\n${observations.map((o) => `• ${o}`).join('\n')}`,
      suggestions: ['مداخله‌ها', 'دانش‌آموزان نیازمند', 'کمک'],
    };
  }

  private interventions(ctx: AIRequest['context']): AIResponse {
    const a = ctx.analytics;
    if (!a) {
      return { text: 'مدیریت مداخله‌ها برای کادر آموزشی است.', suggestions: ['کمک'] };
    }
    return {
      text: `در حال حاضر ${faNum(a.openInterventions)} مداخله‌ی آموزشی باز/در حال اجرا ثبت شده است. برای مشاهده، ایجاد و پیگیری مداخله‌ها به بخش «تحلیل ← مداخله‌ها» برو.`,
      suggestions: ['تحلیل مدرسه', 'دانش‌آموزان نیازمند'],
    };
  }

  private riskSummary(ctx: AIRequest['context']): AIResponse {
    const a = ctx.analytics!;
    const total = a.riskCounts.high + a.riskCounts.attention;
    if (total === 0 && a.riskCounts.insufficientData === 0) {
      return { text: 'هشدار حمایت آموزشی فعالی در داده‌های فعلی نیست.', suggestions: ['تحلیل مدرسه'] };
    }
    return {
      text: `وضعیت هشدارهای حمایت آموزشی (بر اساس شواهد واقعی نمرات، تکالیف و آزمون‌ها):\n\n• اولویت بالا: ${faNum(a.riskCounts.high)} دانش‌آموز\n• نیازمند توجه: ${faNum(a.riskCounts.attention)} دانش‌آموز\n• داده ناکافی (بدون قضاوت): ${faNum(a.riskCounts.insufficientData)} دانش‌آموز\n\nجزئیات شواهد و اقدامات پیشنهادی در بخش «تحلیل ← پشتیبانی دانش‌آموز» موجود است.`,
      suggestions: ['تحلیل مدرسه', 'مداخله‌ها'],
    };
  }

  private help(): AIResponse {
    return {
      text:
        'من می‌توانم:\n' +
        '• وضعیت تکالیف و مهلت‌های تحویل را بگویم\n' +
        '• نمرات و میانگین را نمایش دهم\n' +
        '• آزمون‌ها و برنامه‌ی درسی را مرور کنم\n' +
        '• پیام‌های فورواردشده را خلاصه یا تحلیل کنم\n' +
        '• برای معلم: عملکرد کلاس‌ها را گزارش کنم\n\n' +
        'کافی است سؤال‌ات را به فارسی بنویسی.',
      suggestions: ['تکالیف من را بگو', 'نمراتم', 'سلام'],
    };
  }

  private fallback(ctx: AIRequest['context']): AIResponse {
    const name = ctx.user.displayName.split(' ')[0];
    return {
      text: `متوجه سؤال نشدم ${name}! می‌توانی درباره‌ی تکالیف، نمرات، آزمون‌ها، برنامه یا منابع بپرسی — یا پیام‌های گفت‌وگو را برایم فوروارد کنی.`,
      suggestions: ['کمک', 'تکالیف من را بگو', 'نمراتم'],
    };
  }
}

function normalize(s: string): string {
  return s
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .toLowerCase()
    .trim();
}

function faNum(n: number): string {
  return String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.charAt(Number(d)));
}

function faDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch {
    return iso;
  }
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + '…' : s;
}

/**
 * Composition root: mock mode uses the rule-based adapter; api mode uses the
 * real /ai/chat endpoint. Mock data can never leak into API mode.
 */
export function createAIService(): IAIService {
  return backendMode === 'api' ? new ApiAIAdapter() : new MockAIAdapter();
}
