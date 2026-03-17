export function validateSession(token: string): boolean {
  return token.length > 0;
}

export function handleAuth(ctx: any): void {
  console.log(ctx);
}

function internalHelper(x: number): number {
  return x * 2;
}
