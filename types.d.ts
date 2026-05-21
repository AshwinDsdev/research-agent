declare module 'duckduckgo-search' {
  export function search(query: string, options?: any): Promise<any[]>;
}

declare module 'googlethis' {
  const google: any;
  export default google;
}
