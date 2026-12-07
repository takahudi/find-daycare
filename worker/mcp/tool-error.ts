/** 利用者が引数を直せば解決する、ツール実行時のエラー。MCP では isError: true の結果として返す */
export class ToolError extends Error {
  override name = 'ToolError';
}
