// 区ページ（scripts/seo/ward-page.ts が静的に生成）の表示を整える。React は読み込まない。
import { isVacancyExpired } from '../lib/vacancy-expiry.ts';
import { THEME_STORAGE_KEY, parseTheme, syncThemeColor } from '../app/theme-preference.ts';
import '../index.css';
import './ward-page.css';

try {
  const stored = parseTheme(localStorage.getItem(THEME_STORAGE_KEY));
  if (stored) document.documentElement.dataset.theme = stored;
  syncThemeColor(stored);
} catch {
  // ストレージが使えない環境では端末の設定に従う。
}

// ビルド後に入所日を過ぎた区の空き情報には、アプリと同じ警告を出す。
for (const note of document.querySelectorAll<HTMLElement>('[data-admission-date]')) {
  note.hidden = !isVacancyExpired(note.dataset.admissionDate ?? '', new Date());
}

// 申込みガイドだけにある点数シミュレーターは、区ページ・施設ページで読み込まないよう分けて読む。
const scoreCalculator = document.querySelector<HTMLFormElement>('form[data-score-calculator]');
if (scoreCalculator) void import('./score-calculator.ts').then(({ initScoreCalculator }) => initScoreCalculator(scoreCalculator));
