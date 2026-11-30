import { asTransportError, type ZentaoError } from '../misc/errors.js';

/** One fetch and any raw response bodies that still depend on its abort signal. */
export class RequestLifetime {
  private readonly controller = new AbortController();
  private readonly timer: ReturnType<typeof setTimeout>;
  private timedOut = false;
  private released = false;
  private branches = 0;

  constructor(timeout: number, private readonly externalSignal?: AbortSignal) {
    this.timer = setTimeout(() => {
      this.timedOut = true;
      this.controller.abort();
      this.release();
    }, timeout);
    this.timer.unref?.();

    if (externalSignal?.aborted) this.abortFromExternal();
    else externalSignal?.addEventListener('abort', this.abortFromExternal, { once: true });
  }

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  asError(cause: unknown): ZentaoError {
    return asTransportError(cause, this.signal, this.timedOut);
  }

  private readonly abortFromExternal = () => {
    this.controller.abort(this.externalSignal?.reason);
    this.release();
  };

  private release(): void {
    if (this.released) return;
    this.released = true;
    clearTimeout(this.timer);
    this.externalSignal?.removeEventListener('abort', this.abortFromExternal);
  }

  /** The response owns cleanup once fetch returns a live raw body. */
  finish(): void {
    if (this.branches === 0) this.release();
  }

  transferTo(response: Response): Response {
    this.branches++;
    let branchFinished = false;
    const finishBranch = (bodyComplete: boolean) => {
      if (branchFinished) return;
      branchFinished = true;
      this.branches--;
      if (bodyComplete || this.branches === 0) this.release();
    };

    let prototype: object | null = response;
    let nativeBodyGetter: (() => ReadableStream<Uint8Array> | null) | undefined;
    while (prototype && !nativeBodyGetter) {
      const descriptor = Object.getOwnPropertyDescriptor(prototype, 'body');
      if (descriptor?.get) {
        nativeBodyGetter = descriptor.get.bind(response) as () => ReadableStream<Uint8Array> | null;
      }
      prototype = Object.getPrototypeOf(prototype);
    }
    if (!nativeBodyGetter) {
      finishBranch(true);
      return response;
    }
    if (!nativeBodyGetter()) {
      finishBranch(true);
      return response;
    }

    let wrappedBody: ReadableStream<Uint8Array> | null | undefined;
    Object.defineProperty(response, 'body', {
      configurable: true,
      get() {
        const nativeBody = nativeBodyGetter();
        if (!nativeBody) {
          wrappedBody = null;
          finishBranch(true);
          return null;
        }
        if (wrappedBody === undefined) {
          let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
          const getReader = () => reader ??= nativeBodyGetter!()!.getReader();
          wrappedBody = new ReadableStream<Uint8Array>({
            type: 'bytes',
            async pull(controller) {
              let activeReader: ReadableStreamDefaultReader<Uint8Array>;
              try {
                activeReader = getReader();
              } catch (error) {
                controller.error(error);
                return;
              }
              try {
                const chunk = await activeReader.read();
                if (chunk.done) {
                  finishBranch(true);
                  const byobRequest = 'byobRequest' in controller ? controller.byobRequest : null;
                  controller.close();
                  byobRequest?.respond(0);
                } else {
                  const value = new Uint8Array(chunk.value.byteLength);
                  value.set(chunk.value);
                  controller.enqueue(value);
                }
              } catch (error) {
                finishBranch(true);
                controller.error(error);
              }
            },
            async cancel(reason) {
              const activeReader = getReader();
              try {
                await activeReader.cancel(reason);
              } finally {
                finishBranch(false);
              }
            },
          }, { highWaterMark: 0 });
        }
        return wrappedBody;
      },
    });

    for (const name of ['arrayBuffer', 'blob', 'formData', 'json', 'text', 'bytes']) {
      const original = Reflect.get(response, name) as unknown;
      if (typeof original !== 'function') continue;
      Object.defineProperty(response, name, {
        configurable: true,
        value: (...args: unknown[]) => {
          if (wrappedBody?.locked) {
            return Promise.reject(new TypeError('Response body is locked.'));
          }
          const nativeBody = nativeBodyGetter();
          const canConsume = !response.bodyUsed && !nativeBody?.locked;
          const wrapperReader = canConsume ? response.body?.getReader() : undefined;
          let result: Promise<unknown>;
          try {
            result = Reflect.apply(original, response, args) as Promise<unknown>;
          } catch (error) {
            wrapperReader?.releaseLock();
            throw error;
          }
          if (!canConsume) return result;
          return result.then(
            (value) => {
              wrapperReader?.releaseLock();
              finishBranch(true);
              return value;
            },
            (error) => {
              wrapperReader?.releaseLock();
              if (response.bodyUsed) finishBranch(true);
              throw error;
            },
          );
        },
      });
    }

    const clone = response.clone.bind(response);
    Object.defineProperty(response, 'clone', {
      configurable: true,
      value: () => {
        if (wrappedBody?.locked) throw new TypeError('Response body is locked.');
        return this.transferTo(clone());
      },
    });
    return response;
  }
}
