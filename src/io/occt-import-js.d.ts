declare module 'occt-import-js' {
  const factory: (opts?: { locateFile?: (path: string) => string }) => Promise<{
    ReadStepFile(content: Uint8Array, params: object | null): unknown;
  }>;
  export default factory;
}
