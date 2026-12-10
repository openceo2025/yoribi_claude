// 写真（fixtures/photos）を URL として読む（Vite が解決する）。
declare module '*.jpg' {
  const url: string;
  export default url;
}
