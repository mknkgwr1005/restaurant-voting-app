import { FooterNavigation } from "../components/FooterNavigation";
import styles from "../assets/scss/home.module.scss";

export function Home() {
  return (
    <div className={styles.page}>
      <nav className={styles.groups} aria-label="グループ">
        <a href="/group/register">
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <circle cx="9" cy="7" r="4" />
            <path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2M17 3a4 4 0 0 1 0 8m2 4a4 4 0 0 1 3 4v2" />
          </svg>
          新規グループを作成
        </a>
        <a href="/group/find">
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <circle cx="6" cy="5" r="2" />
            <circle cx="18" cy="5" r="2" />
            <circle cx="12" cy="12" r="2.5" />
            <path d="M2 14v-1a2 2 0 0 1 2-2h2m12 0h2a2 2 0 0 1 2 2v1M7 22v-1a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1" />
          </svg>
          作成したグループを確認
        </a>
      </nav>
      <FooterNavigation />
    </div>
  );
}
