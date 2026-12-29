export interface AboutConfig {
  appNameFa: string;
  appNameEn: string;
  version: string;
  developerNameFa: string;
  developerTitleFa: string;
  developerBioParagraphs: readonly string[];
  missionTitleFa: string;
  missionDescriptionFa: string;
  visionTitleFa: string;
  visionDescriptionFa: string;
  attributionFa: string;
  attributionEn: string;
  copyrightFa: string;
}

export const ABOUT_CONFIG: AboutConfig = {
  appNameFa: 'شاد هوش',
  appNameEn: 'Shad Hosh',
  version: '1.0.0',
  developerNameFa: 'سینا گنجی',
  developerTitleFa: 'برنامه‌نویس و توسعه‌دهنده ابزارهای هوش مصنوعی',
  developerBioParagraphs: [
    'سینا گنجی، برنامه‌نویس و توسعه‌دهنده وب، اپلیکیشن و ابزارهای هوش مصنوعی است. او به طراحی و توسعه محصولات دیجیتال، فناوری‌های نوین، هوش مصنوعی و ساخت ابزارهایی با کاربرد واقعی علاقه‌مند است.',
    'شاد هوش با هدف ایجاد بستری هوشمند برای ارتباط بهتر میان دانش‌آموزان، معلمان و مدیران مدارس طراحی شده است.',
  ],
  missionTitleFa: 'ماموریت شاد هوش',
  missionDescriptionFa:
    'فراهم‌سازی فضای ارتباطی منظم، امن و اختصاصی برای مدارس جهت تسهیل تعامل میان دانش‌آموزان، دبیران، معاونان و مدیریت مدرسه، با آغاز از مدرسه دانش‌افزای گروس و آماده برای میزبانی از مدارس متعدد.',
  visionTitleFa: 'چشم‌انداز محصول',
  visionDescriptionFa:
    'تبدیل شدن به یک اکوسیستم جامع آموزشی هوشمند که در کنار پیام‌رسانی مدرسه‌محور، ابزارهای تکالیف، آزمون، ارزیابی پیشرفت تحصیلی و دستیارهای هوشمند یادگیری و تدریس را در قالبی یکپارچه ارائه دهد.',
  attributionFa: 'طراحی و توسعه توسط سینا گنجی',
  attributionEn: 'Designed & Developed by Sina Ganji',
  copyrightFa: '© ۱۴۰۵ — تمامی حقوق طراحی و کدنویسی این نرم‌افزار برای پلتفرم شاد هوش محفوظ است.',
};
