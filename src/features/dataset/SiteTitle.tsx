import styles from './SiteTitle.module.css';

// サイト名は検索の入口なので GLOSSARY の例外として「保育園」と書く（scripts/seo/site.ts の SITE_NAME と揃える）。
export function SiteTitle({ area, title }: { area: string; title?: string }) {
  return (
    <h1 className={styles.heading} title={title}>
      {area}の保育園 <span>空き状況マップ</span>
    </h1>
  );
}
