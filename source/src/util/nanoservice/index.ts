/* c8 ignore start -- error classes and live NanoPort creation */

import * as Live from "./live.js";
import type * as Proto from "./proto.js";

export type Send = Proto.Send;
export const registry = Live.registry;

export function listen<S extends Send, R extends Send>(
  name: string,
  svc: NanoService<S, R>,
) {
  Live.registry.register(name, svc as unknown as NanoService<Send, Send>);
}

/** Start accepting connections immediately, holding them until the
 * corresponding service is registered with listen().  Must be called
 * synchronously at service-worker startup (see SvcRegistry.listenEarly()). */
export function listenEarly() {
  Live.registry.listenEarly();
}

/** A reasonable keepalive interval for connect(): how often clients ping the
 * service, to keep the (Chrome MV3) background service worker alive while a
 * client is connected.  Chrome stops idle workers after 30 seconds. */
export const KEEPALIVE_MS = 20000;

export function connect<S extends Send, R extends Send>(
  name: string,
  options?: {keepaliveMs?: number},
): NanoPort<S, R> {
  return Live.Port.connect(name, options);
}

export interface NanoService<C extends Send, S extends Send> {
  onConnect?: (port: NanoPort<S, C>) => void;
  onDisconnect?: (port: NanoPort<S, C>) => void;
  onRequest?: (port: NanoPort<S, C>, msg: C) => Promise<S>;
  onNotify?: (port: NanoPort<S, C>, msg: C) => void;
}

export interface NanoPort<S extends Send, R extends Send> {
  readonly name: string;

  defaultTimeoutMS?: number;

  onDisconnect?: (port: NanoPort<S, R>) => void;
  onRequest?: (msg: R) => Promise<S>;
  onNotify?: (msg: R) => void;

  readonly error?: {message?: string};

  request(msg: S, options?: {timeout_ms?: number}): Promise<R>;
  notify(msg: S): void;
  disconnect(): void;
}

export class RemoteNanoError extends Error {
  private readonly remote: Proto.ErrorResponse;

  constructor(remote: Proto.ErrorResponse) {
    super(remote.message);
    this.remote = remote;
    // Actual property assignment is required here so it goes into the correct
    // slot in the Error base class.
    this.stack = `${this.stack}\n\nRemote Stack:\n${this.remote.stack}`;
  }

  get name(): string {
    return this.remote.name;
  }
  get data(): Send | undefined {
    return this.remote.data;
  }
}

export class NanoPortError extends Error {}

export class NanoTimeoutError extends NanoPortError {
  readonly portName: string;
  readonly request: Send;
  readonly tag: string;
  constructor(portName: string, request: Send, tag: string) {
    super(`${portName}: Request timed out`);
    this.portName = portName;
    this.name = "NanoTimeoutError";
    this.request = request;
    this.tag = tag;
  }
}

export class NanoDisconnectedError extends NanoPortError {
  readonly portName: string;
  readonly tag: string;
  constructor(portName: string, tag: string) {
    super(`${portName}: Port was disconnected while waiting for response`);
    this.portName = portName;
    this.name = "NanoDisconnectedError";
    this.tag = tag;
  }
}
