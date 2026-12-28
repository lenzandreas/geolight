/** The short text a player can copy after a daily puzzle: the day, the stars, the streak and a link to the same puzzle. */
import { language, t } from '../i18n';
import { dayName } from '../level/daily';

export function shareText(key: string, stars: number, streak: number, page: string): string {
  const result = ['★'.repeat(stars) + '☆'.repeat(3 - stars), ...(streak > 1 ? [t('dailyStreak', { n: streak })] : [])];
  return [`${t('appTitle')} · ${dayName(key, language())}`, result.join(' · '), `${page}#/daily/${key}`].join('\n');
}
