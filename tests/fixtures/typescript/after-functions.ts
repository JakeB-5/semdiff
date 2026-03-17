export function authenticateRequest(req: Request): boolean {
  return req.headers.has('authorization');
}

export function handleAuth(context: any, verbose: boolean = false): void {
  if (verbose) console.log(context);
}

function internalHelper(x: number): number {
  return x * 3;
}
