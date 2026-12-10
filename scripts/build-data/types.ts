import type { AuditCode } from './audit.ts';

export interface TableCell {
  span: number;
  html: string;
  text: string;
}

/** 通常の処理として記録するだけのもの（build-warnings.txt には書かず、件数を標準出力に出す） */
export type InfoCode = 'VACANCY_ALL_DASH_EXCLUDED' | 'PDF_RENAMED' | 'KIGYO_MATCHED_BY_NAME' | 'KIGYO_MATCHED_WITHOUT_PHONE';

/** 区ごとのビルドの報告先。warn は人が判断する警告、error は facilities.json を書き出さない不整合 */
export interface Reporter {
  warn(code: AuditCode, message: string): void;
  error(code: AuditCode, message: string): void;
  info(code: InfoCode, message: string): void;
}
export type CellValue = string | number | boolean | null | undefined;
