/** Thrown when user input is not a usable domain name. */
export class InvalidDomainError extends Error {
  override readonly name = "InvalidDomainError";
  readonly input: string;
  constructor(input: string, reason: string) {
    super(`Invalid domain "${input}": ${reason}`);
    this.input = input;
  }
}

/** Thrown when a list cannot be downloaded or has an unexpected shape. */
export class SourceFetchError extends Error {
  override readonly name = "SourceFetchError";
  readonly source: string;
  constructor(source: string, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.source = source;
  }
}
